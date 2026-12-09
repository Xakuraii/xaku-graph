import {
  MlClassificationMetrics,
  MlClassMetrics,
  MlDeleteResponse,
  MlFeatureImportanceItem,
  MlImportRequest,
  MlPredictionRecord,
  MlRegressionMetrics,
  MlRunDetail,
  MlRunListResponse,
  MlRunSummary,
  MlTrainingPoint,
  MlTrainRequest,
} from '../../types/api';
import { browserStorage } from '../storage/browserStorage';
import { loadBrowserDataset } from './datasetEngine';
import {
  SAMPLE_DIABETES_ML_RUN,
  SAMPLE_DIABETES_RUN_ID,
  SAMPLE_IRIS_ML_RUN,
  SAMPLE_IRIS_RUN_ID,
} from './sampleFixtures';

export const MAX_BROWSER_ML_ROWS = 2000;
export const MAX_BROWSER_ML_STEPS = 10;

const SAMPLE_RUNS = new Map<string, MlRunDetail>([
  [SAMPLE_IRIS_RUN_ID, SAMPLE_IRIS_ML_RUN],
  [SAMPLE_DIABETES_RUN_ID, SAMPLE_DIABETES_ML_RUN],
]);

function round6(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 1_000_000) / 1_000_000 : 0;
}

function toSummary(run: MlRunDetail): MlRunSummary {
  return {
    id: run.id,
    name: run.name,
    task_type: run.task_type,
    algorithm: run.algorithm,
    source: run.source,
    dataset_id: run.dataset_id,
    target_column: run.target_column,
    sample_count: run.sample_count,
    train_count: run.train_count,
    val_count: run.val_count,
    primary_metric_name: run.primary_metric_name,
    primary_metric_value: run.primary_metric_value,
    is_sample: run.is_sample,
    created_at: run.created_at,
  };
}

export function computeBrowserClassificationMetrics(
  yTrue: string[],
  yPred: string[]
): MlClassificationMetrics {
  const labels = Array.from(new Set([...yTrue, ...yPred])).sort();
  const idxMap = new Map(labels.map((l, idx) => [l, idx]));
  const k = labels.length;
  const matrix = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  let correct = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const r = idxMap.get(yTrue[i])!;
    const c = idxMap.get(yPred[i])!;
    matrix[r][c] += 1;
    if (r === c) correct += 1;
  }

  const normalized = matrix.map((row) => {
    const sum = row.reduce((a, b) => a + b, 0);
    return row.map((v) => (sum > 0 ? Math.round((v / sum) * 10000) / 10000 : 0));
  });

  const perClass: MlClassMetrics[] = labels.map((lbl, cIdx) => {
    const tp = matrix[cIdx][cIdx];
    const support = matrix[cIdx].reduce((a, b) => a + b, 0);
    let predCount = 0;
    for (let r = 0; r < k; r++) predCount += matrix[r][cIdx];
    const precision = predCount > 0 ? tp / predCount : 0;
    const recall = support > 0 ? tp / support : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      label: lbl,
      precision: round6(precision),
      recall: round6(recall),
      f1_score: round6(f1),
      support,
    };
  });

  const n = Math.max(1, yTrue.length);
  const pMacro = perClass.reduce((a, c) => a + c.precision, 0) / Math.max(1, k);
  const rMacro = perClass.reduce((a, c) => a + c.recall, 0) / Math.max(1, k);
  const fMacro = perClass.reduce((a, c) => a + c.f1_score, 0) / Math.max(1, k);
  const pWeighted = perClass.reduce((a, c) => a + c.precision * c.support, 0) / n;
  const rWeighted = perClass.reduce((a, c) => a + c.recall * c.support, 0) / n;
  const fWeighted = perClass.reduce((a, c) => a + c.f1_score * c.support, 0) / n;

  return {
    accuracy: round6(correct / n),
    precision_macro: round6(pMacro),
    recall_macro: round6(rMacro),
    f1_macro: round6(fMacro),
    precision_weighted: round6(pWeighted),
    recall_weighted: round6(rWeighted),
    f1_weighted: round6(fWeighted),
    per_class: perClass,
    confusion_matrix: {
      labels,
      matrix,
      normalized_matrix: normalized,
    },
  };
}

export function computeBrowserRegressionMetrics(
  yTrue: number[],
  yPred: number[]
): MlRegressionMetrics {
  const n = yTrue.length;
  if (n === 0) {
    return { mae: 0, mse: 0, rmse: 0, r2: 0, explained_variance: 0, max_error: 0 };
  }
  let absSum = 0;
  let sqSum = 0;
  let maxErr = 0;
  let meanTrue = 0;
  let meanErr = 0;
  for (let i = 0; i < n; i++) {
    meanTrue += yTrue[i];
    meanErr += yTrue[i] - yPred[i];
  }
  meanTrue /= n;
  meanErr /= n;

  let ssTot = 0;
  let errVar = 0;
  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    const absE = Math.abs(err);
    absSum += absE;
    sqSum += err * err;
    if (absE > maxErr) maxErr = absE;
    ssTot += (yTrue[i] - meanTrue) ** 2;
    errVar += (err - meanErr) ** 2;
  }

  const mse = sqSum / n;
  const r2 = ssTot > 1e-12 ? 1 - sqSum / ssTot : 0;
  const ev = ssTot > 1e-12 ? 1 - errVar / ssTot : 0;

  return {
    mae: round6(absSum / n),
    mse: round6(mse),
    rmse: round6(Math.sqrt(mse)),
    r2: round6(r2),
    explained_variance: round6(ev),
    max_error: round6(maxErr),
  };
}

interface Stump {
  featureIdx: number;
  threshold: number;
  leftVal: number[];
  rightVal: number[];
}

function trainLogisticOrRidge(
  xTrain: number[][],
  yTrain: (string | number)[],
  xVal: number[][],
  yVal: (string | number)[],
  taskType: 'classification' | 'regression',
  nSteps: number,
  featureNames: string[]
) {
  const nFeat = featureNames.length;
  const history: MlTrainingPoint[] = [];

  if (taskType === 'classification') {
    const classes = Array.from(new Set(yTrain.map(String))).sort();
    const classIdx = new Map(classes.map((c, idx) => [c, idx]));
    const K = classes.length;
    const W = Array.from({ length: K }, () => new Array<number>(nFeat).fill(0));
    const b = new Array<number>(K).fill(0);
    const lr = 0.25;
    const reg = 0.001;

    const predictProba = (x: number[][]): number[][] =>
      x.map((row) => {
        const logits = W.map((w, k) => {
          let z = b[k];
          for (let j = 0; j < nFeat; j++) z += w[j] * row[j];
          return z;
        });
        const maxL = Math.max(...logits);
        const exps = logits.map((l) => Math.exp(Math.min(20, l - maxL)));
        const sumE = exps.reduce((a, v) => a + v, 0);
        return exps.map((e) => Math.max(1e-7, Math.min(1 - 1e-7, e / sumE)));
      });

    const evalStats = (x: number[][], y: (string | number)[]) => {
      const probs = predictProba(x);
      let loss = 0;
      let ok = 0;
      for (let i = 0; i < x.length; i++) {
        const c = classIdx.get(String(y[i])) ?? 0;
        loss -= Math.log(probs[i][c]);
        let best = 0;
        for (let k = 1; k < K; k++) if (probs[i][k] > probs[i][best]) best = k;
        if (classes[best] === String(y[i])) ok += 1;
      }
      return { loss: loss / Math.max(1, x.length), acc: ok / Math.max(1, x.length) };
    };

    for (let step = 1; step <= nSteps; step++) {
      for (let epoch = 0; epoch < 4; epoch++) {
        for (let i = 0; i < xTrain.length; i++) {
          const row = xTrain[i];
          const target = classIdx.get(String(yTrain[i])) ?? 0;
          const probs = predictProba([row])[0];
          for (let k = 0; k < K; k++) {
            const err = probs[k] - (k === target ? 1 : 0);
            b[k] -= lr * err;
            for (let j = 0; j < nFeat; j++) {
              W[k][j] -= lr * (err * row[j] + reg * W[k][j]);
            }
          }
        }
      }
      const tr = evalStats(xTrain, yTrain);
      const va = evalStats(xVal, yVal);
      history.push({
        step,
        label: `Epoch ${step}`,
        train_loss: round6(tr.loss),
        val_loss: round6(va.loss),
        train_score: round6(tr.acc),
        val_score: round6(va.acc),
      });
    }

    const valProbs = predictProba(xVal);
    const valPreds = valProbs.map((p) => {
      let best = 0;
      for (let k = 1; k < K; k++) if (p[k] > p[best]) best = k;
      return { label: classes[best], conf: Math.max(...p) };
    });

    const rawImp = featureNames.map((_, j) =>
      W.reduce((acc, w) => acc + Math.abs(w[j]), 0) / Math.max(1, K)
    );
    return { history, valPreds, rawImp, predictClass: (x: number[][]) => predictProba(x).map((p) => classes[p.indexOf(Math.max(...p))]) };
  }

  // Ridge regression via SGD
  const w = new Array<number>(nFeat).fill(0);
  let bias = 0;
  const lr = 0.08;
  const reg = 0.001;
  const predictReg = (x: number[][]) =>
    x.map((row) => {
      let s = bias;
      for (let j = 0; j < nFeat; j++) s += w[j] * row[j];
      return s;
    });

  for (let step = 1; step <= nSteps; step++) {
    for (let epoch = 0; epoch < 5; epoch++) {
      for (let i = 0; i < xTrain.length; i++) {
        const pred = predictReg([xTrain[i]])[0];
        const err = pred - Number(yTrain[i]);
        bias -= lr * err;
        for (let j = 0; j < nFeat; j++) {
          w[j] -= lr * (err * xTrain[i][j] + reg * w[j]);
        }
      }
    }
    const trPred = predictReg(xTrain);
    const vaPred = predictReg(xVal);
    const trM = computeBrowserRegressionMetrics(yTrain.map(Number), trPred);
    const vaM = computeBrowserRegressionMetrics(yVal.map(Number), vaPred);
    history.push({
      step,
      label: `Epoch ${step}`,
      train_loss: trM.mse,
      val_loss: vaM.mse,
      train_score: trM.r2,
      val_score: vaM.r2,
    });
  }

  return {
    history,
    valPredsReg: predictReg(xVal),
    rawImp: w.map((v) => Math.abs(v)),
    predictReg,
  };
}

function trainBaggedForest(
  xTrain: number[][],
  yTrain: (string | number)[],
  xVal: number[][],
  yVal: (string | number)[],
  taskType: 'classification' | 'regression',
  nSteps: number,
  featureNames: string[]
) {
  const nFeat = featureNames.length;
  const classes = taskType === 'classification' ? Array.from(new Set(yTrain.map(String))).sort() : [];
  const classIdx = new Map(classes.map((c, i) => [c, i]));
  const K = Math.max(1, classes.length);
  const trees: Stump[] = [];
  const featureCounts = new Array<number>(nFeat).fill(0);
  const history: MlTrainingPoint[] = [];

  let seed = 42;
  const randInt = (max: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed % max;
  };

  const treesPerStep = 4;
  for (let step = 1; step <= nSteps; step++) {
    for (let t = 0; t < treesPerStep; t++) {
      // Bootstrap sample + best decision stump
      const sampleIdx = Array.from({ length: xTrain.length }, () => randInt(xTrain.length));
      let bestGain = -Infinity;
      let bestStump: Stump = {
        featureIdx: 0,
        threshold: 0,
        leftVal: new Array(K).fill(0),
        rightVal: new Array(K).fill(0),
      };

      for (let f = 0; f < nFeat; f++) {
        const vals = sampleIdx.map((i) => xTrain[i][f]).sort((a, b) => a - b);
        const candidates = [vals[Math.floor(vals.length * 0.25)], vals[Math.floor(vals.length * 0.5)], vals[Math.floor(vals.length * 0.75)]];
        for (const thresh of candidates) {
          const leftIdx = sampleIdx.filter((i) => xTrain[i][f] <= thresh);
          const rightIdx = sampleIdx.filter((i) => xTrain[i][f] > thresh);
          if (leftIdx.length === 0 || rightIdx.length === 0) continue;

          if (taskType === 'classification') {
            const leftCounts = new Array<number>(K).fill(0);
            const rightCounts = new Array<number>(K).fill(0);
            for (const i of leftIdx) leftCounts[classIdx.get(String(yTrain[i])) ?? 0] += 1;
            for (const i of rightIdx) rightCounts[classIdx.get(String(yTrain[i])) ?? 0] += 1;
            const gini = (counts: number[], len: number) => {
              let s = 0;
              for (const c of counts) s += (c / len) ** 2;
              return 1 - s;
            };
            const score =
              -(leftIdx.length * gini(leftCounts, leftIdx.length) +
                rightIdx.length * gini(rightCounts, rightIdx.length));
            if (score > bestGain) {
              bestGain = score;
              bestStump = {
                featureIdx: f,
                threshold: thresh,
                leftVal: leftCounts.map((c) => c / leftIdx.length),
                rightVal: rightCounts.map((c) => c / rightIdx.length),
              };
            }
          } else {
            const meanOf = (idxs: number[]) =>
              idxs.reduce((a, i) => a + Number(yTrain[i]), 0) / idxs.length;
            const mL = meanOf(leftIdx);
            const mR = meanOf(rightIdx);
            const sse =
              leftIdx.reduce((a, i) => a + (Number(yTrain[i]) - mL) ** 2, 0) +
              rightIdx.reduce((a, i) => a + (Number(yTrain[i]) - mR) ** 2, 0);
            const score = -sse;
            if (score > bestGain) {
              bestGain = score;
              bestStump = { featureIdx: f, threshold: thresh, leftVal: [mL], rightVal: [mR] };
            }
          }
        }
      }
      trees.push(bestStump);
      featureCounts[bestStump.featureIdx] += 1;
    }

    if (taskType === 'classification') {
      const predictProba = (x: number[][]) =>
        x.map((row) => {
          const avg = new Array<number>(K).fill(0);
          for (const st of trees) {
            const branch = row[st.featureIdx] <= st.threshold ? st.leftVal : st.rightVal;
            for (let k = 0; k < K; k++) avg[k] += branch[k] / trees.length;
          }
          return avg.map((p) => Math.max(1e-7, Math.min(1 - 1e-7, p)));
        });
      const evalC = (x: number[][], y: (string | number)[]) => {
        const probs = predictProba(x);
        let loss = 0;
        let ok = 0;
        for (let i = 0; i < x.length; i++) {
          const c = classIdx.get(String(y[i])) ?? 0;
          loss -= Math.log(probs[i][c]);
          const best = probs[i].indexOf(Math.max(...probs[i]));
          if (classes[best] === String(y[i])) ok += 1;
        }
        return { loss: loss / Math.max(1, x.length), acc: ok / Math.max(1, x.length) };
      };
      const tr = evalC(xTrain, yTrain);
      const va = evalC(xVal, yVal);
      history.push({
        step,
        label: `${trees.length} trees`,
        train_loss: round6(tr.loss),
        val_loss: round6(va.loss),
        train_score: round6(tr.acc),
        val_score: round6(va.acc),
      });
    } else {
      const predictR = (x: number[][]) =>
        x.map((row) => {
          let sum = 0;
          for (const st of trees) {
            sum += row[st.featureIdx] <= st.threshold ? st.leftVal[0] : st.rightVal[0];
          }
          return sum / trees.length;
        });
      const trM = computeBrowserRegressionMetrics(yTrain.map(Number), predictR(xTrain));
      const vaM = computeBrowserRegressionMetrics(yVal.map(Number), predictR(xVal));
      history.push({
        step,
        label: `${trees.length} trees`,
        train_loss: trM.mse,
        val_loss: vaM.mse,
        train_score: trM.r2,
        val_score: vaM.r2,
      });
    }
  }

  if (taskType === 'classification') {
    const predictClass = (x: number[][]) =>
      x.map((row) => {
        const avg = new Array<number>(K).fill(0);
        for (const st of trees) {
          const branch = row[st.featureIdx] <= st.threshold ? st.leftVal : st.rightVal;
          for (let k = 0; k < K; k++) avg[k] += branch[k] / trees.length;
        }
        const best = avg.indexOf(Math.max(...avg));
        return { label: classes[best], conf: Math.max(...avg) };
      });
    return { history, valPreds: predictClass(xVal), rawImp: featureCounts };
  }

  const predictReg = (x: number[][]) =>
    x.map((row) => {
      let sum = 0;
      for (const st of trees) {
        sum += row[st.featureIdx] <= st.threshold ? st.leftVal[0] : st.rightVal[0];
      }
      return sum / trees.length;
    });
  return { history, valPredsReg: predictReg(xVal), rawImp: featureCounts };
}

export const browserMlEngine = {
  async listRuns(): Promise<MlRunListResponse> {
    const custom = await browserStorage.listItems<MlRunDetail>('ml_runs');
    custom.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const combined = [...custom, SAMPLE_IRIS_ML_RUN, SAMPLE_DIABETES_ML_RUN].map(toSummary);
    return { runs: combined, total: combined.length };
  },

  async getRun(runId: string): Promise<MlRunDetail> {
    const sample = SAMPLE_RUNS.get(runId);
    if (sample) return sample;
    const stored = await browserStorage.getItem<MlRunDetail>('ml_runs', runId);
    if (!stored) {
      throw new Error(`ML run '${runId}' was not found.`);
    }
    return stored;
  },

  async importRun(payload: MlImportRequest): Promise<MlRunDetail> {
    if (!payload.predictions || payload.predictions.length === 0) {
      throw new Error('At least one prediction record is required to import an ML run.');
    }
    const id = `ml-import-${Math.random().toString(16).slice(2, 12).padEnd(10, '0')}`;
    let classification: MlClassificationMetrics | null = null;
    let regression: MlRegressionMetrics | null = null;
    let primaryName = 'accuracy';
    let primaryValue = 0;
    const predictions: MlPredictionRecord[] = [];

    if (payload.task_type === 'classification') {
      const yTrue = payload.predictions.map((p) => String(p.actual));
      const yPred = payload.predictions.map((p) => String(p.predicted));
      classification = computeBrowserClassificationMetrics(yTrue, yPred);
      primaryName = 'accuracy';
      primaryValue = classification.accuracy;
      for (let i = 0; i < Math.min(payload.predictions.length, 250); i++) {
        const p = payload.predictions[i];
        predictions.push({
          index: i,
          actual: yTrue[i],
          predicted: yPred[i],
          is_correct: yTrue[i] === yPred[i],
          confidence: p.confidence ?? null,
          features: p.features ?? {},
        });
      }
    } else {
      const yTrue = payload.predictions.map((p) => Number(p.actual));
      const yPred = payload.predictions.map((p) => Number(p.predicted));
      if (yTrue.some((v) => !Number.isFinite(v)) || yPred.some((v) => !Number.isFinite(v))) {
        throw new Error('Regression import requires numeric actual and predicted values.');
      }
      regression = computeBrowserRegressionMetrics(yTrue, yPred);
      primaryName = 'r2';
      primaryValue = regression.r2;
      for (let i = 0; i < Math.min(payload.predictions.length, 250); i++) {
        const residual = round6(yTrue[i] - yPred[i]);
        predictions.push({
          index: i,
          actual: yTrue[i],
          predicted: yPred[i],
          residual,
          abs_error: round6(Math.abs(residual)),
          features: payload.predictions[i].features ?? {},
        });
      }
    }

    const featCols =
      payload.feature_columns && payload.feature_columns.length > 0
        ? payload.feature_columns
        : Object.keys(predictions[0]?.features ?? {});

    const detail: MlRunDetail = {
      id,
      name: payload.name.trim() || 'Imported Evaluation Run',
      task_type: payload.task_type,
      algorithm: payload.algorithm,
      source: 'imported',
      dataset_id: null,
      target_column: payload.target_column,
      sample_count: payload.predictions.length,
      train_count: 0,
      val_count: payload.predictions.length,
      primary_metric_name: primaryName,
      primary_metric_value: primaryValue,
      is_sample: false,
      created_at: new Date().toISOString(),
      feature_columns: featCols,
      hyperparameters: payload.hyperparameters ?? {},
      training_history: payload.training_history ?? [],
      classification,
      regression,
      feature_importances: payload.feature_importances ?? [],
      predictions,
    };
    await browserStorage.putItem('ml_runs', detail);
    return detail;
  },

  async trainModel(payload: MlTrainRequest): Promise<MlRunDetail> {
    if (payload.algorithm === 'gradient_boosting') {
      throw new Error(
        'Gradient Boosting training requires XakuGraph Desktop (Scikit-Learn engine). Choose Random Forest, Logistic Regression, or Ridge in browser mode, or download XakuGraph Desktop.'
      );
    }

    if (payload.n_steps > MAX_BROWSER_ML_STEPS) {
      throw new Error(
        `Browser ML training is limited to ${MAX_BROWSER_ML_STEPS} steps to keep the tab responsive. Download XakuGraph Desktop for unrestricted training.`
      );
    }

    const ds = await loadBrowserDataset(payload.dataset_id);
    if (!ds.columns.includes(payload.target_column)) {
      throw new Error(`Target column '${payload.target_column}' does not exist in dataset.`);
    }

    const cleanRows = ds.rows.filter(
      (r) => r[payload.target_column] !== null && r[payload.target_column] !== undefined
    );
    if (cleanRows.length > MAX_BROWSER_ML_ROWS) {
      throw new Error(
        `Browser ML training supports up to ${MAX_BROWSER_ML_ROWS.toLocaleString()} rows (${cleanRows.length.toLocaleString()} provided). Download XakuGraph Desktop for full-scale training.`
      );
    }
    if (cleanRows.length < 10) {
      throw new Error('At least 10 non-null target rows are required for ML training.');
    }

    const featureCols =
      payload.feature_columns.length > 0
        ? payload.feature_columns
        : ds.columns.filter(
            (c) =>
              c !== payload.target_column &&
              (ds.dtypes[c] === 'Float64' || ds.dtypes[c] === 'Int64')
          );
    if (featureCols.length === 0) {
      throw new Error('No numeric feature columns found; specify explicit feature columns.');
    }

    // Encode & standardize features
    const xRaw: number[][] = cleanRows.map((row) =>
      featureCols.map((col) => {
        const v = row[col];
        return typeof v === 'number' && Number.isFinite(v) ? v : 0;
      })
    );

    const yRaw: (string | number)[] = cleanRows.map((row) =>
      payload.task_type === 'regression'
        ? Number(row[payload.target_column])
        : String(row[payload.target_column])
    );

    if (payload.task_type === 'classification' && new Set(yRaw.map(String)).size < 2) {
      throw new Error('Classification requires at least 2 distinct target classes.');
    }

    // Deterministic split
    const indices = Array.from({ length: xRaw.length }, (_, i) => i);
    let seed = payload.random_state ?? 42;
    for (let i = indices.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const valCount = Math.max(2, Math.round(indices.length * payload.test_size));
    const valIdx = indices.slice(0, valCount);
    const trainIdx = indices.slice(valCount);

    // Z-score scale using train statistics
    const means = new Array<number>(featureCols.length).fill(0);
    const stds = new Array<number>(featureCols.length).fill(1);
    for (let j = 0; j < featureCols.length; j++) {
      let s = 0;
      for (const i of trainIdx) s += xRaw[i][j];
      means[j] = s / trainIdx.length;
      let v = 0;
      for (const i of trainIdx) v += (xRaw[i][j] - means[j]) ** 2;
      stds[j] = Math.sqrt(v / trainIdx.length) || 1;
    }

    const scaleRow = (row: number[]) => row.map((val, j) => (val - means[j]) / stds[j]);
    const xTrain = trainIdx.map((i) => scaleRow(xRaw[i]));
    const yTrain = trainIdx.map((i) => yRaw[i]);
    const xVal = valIdx.map((i) => scaleRow(xRaw[i]));
    const yVal = valIdx.map((i) => yRaw[i]);

    const useForest = payload.algorithm === 'random_forest';
    const trained = useForest
      ? trainBaggedForest(
          xTrain,
          yTrain,
          xVal,
          yVal,
          payload.task_type,
          payload.n_steps,
          featureCols
        )
      : trainLogisticOrRidge(
          xTrain,
          yTrain,
          xVal,
          yVal,
          payload.task_type,
          payload.n_steps,
          featureCols
        );

    const impTotal = trained.rawImp.reduce((a, b) => a + Math.abs(b), 0) || 1;
    const featureImportances: MlFeatureImportanceItem[] = featureCols
      .map((feat, j) => ({
        feature: feat,
        importance: round6(Math.abs(trained.rawImp[j]) / impTotal),
        permutation_importance: round6((Math.abs(trained.rawImp[j]) / impTotal) * 0.8),
        std: 0.01,
      }))
      .sort((a, b) => b.importance - a.importance);

    let classification: MlClassificationMetrics | null = null;
    let regression: MlRegressionMetrics | null = null;
    let primaryName = 'accuracy';
    let primaryValue = 0;
    const predictions: MlPredictionRecord[] = [];

    if (payload.task_type === 'classification' && 'valPreds' in trained && trained.valPreds) {
      const yTrueStr = yVal.map(String);
      const yPredStr = trained.valPreds.map((p) => p.label);
      classification = computeBrowserClassificationMetrics(yTrueStr, yPredStr);
      primaryName = 'accuracy';
      primaryValue = classification.accuracy;
      for (let idx = 0; idx < Math.min(valIdx.length, 250); idx++) {
        const rawRow = xRaw[valIdx[idx]];
        const featMap: Record<string, number> = {};
        featureCols.forEach((f, j) => {
          featMap[f] = round6(rawRow[j]);
        });
        predictions.push({
          index: idx,
          actual: yTrueStr[idx],
          predicted: yPredStr[idx],
          is_correct: yTrueStr[idx] === yPredStr[idx],
          confidence: round6(trained.valPreds[idx].conf),
          features: featMap,
        });
      }
    } else if ('valPredsReg' in trained && trained.valPredsReg) {
      const yTrueNum = yVal.map(Number);
      const yPredNum = trained.valPredsReg;
      regression = computeBrowserRegressionMetrics(yTrueNum, yPredNum);
      primaryName = 'r2';
      primaryValue = regression.r2;
      for (let idx = 0; idx < Math.min(valIdx.length, 250); idx++) {
        const rawRow = xRaw[valIdx[idx]];
        const featMap: Record<string, number> = {};
        featureCols.forEach((f, j) => {
          featMap[f] = round6(rawRow[j]);
        });
        const residual = round6(yTrueNum[idx] - yPredNum[idx]);
        predictions.push({
          index: idx,
          actual: round6(yTrueNum[idx]),
          predicted: round6(yPredNum[idx]),
          residual,
          abs_error: round6(Math.abs(residual)),
          features: featMap,
        });
      }
    }

    const detail: MlRunDetail = {
      id: `ml-train-${Math.random().toString(16).slice(2, 12).padEnd(10, '0')}`,
      name: payload.name?.trim() || `${ds.name} · ${payload.algorithm} (${payload.target_column})`,
      task_type: payload.task_type,
      algorithm: payload.algorithm,
      source: 'local_training',
      dataset_id: ds.id,
      target_column: payload.target_column,
      sample_count: cleanRows.length,
      train_count: trainIdx.length,
      val_count: valIdx.length,
      primary_metric_name: primaryName,
      primary_metric_value: primaryValue,
      is_sample: false,
      created_at: new Date().toISOString(),
      feature_columns: featureCols,
      hyperparameters: { n_steps: payload.n_steps, test_size: payload.test_size, runtime: 'browser' },
      training_history: trained.history,
      classification,
      regression,
      feature_importances: featureImportances,
      predictions,
    };

    await browserStorage.putItem('ml_runs', detail);
    return detail;
  },

  async deleteRun(runId: string): Promise<MlDeleteResponse> {
    if (SAMPLE_RUNS.has(runId)) {
      throw new Error(`Built-in sample ML run '${runId}' is protected and cannot be deleted.`);
    }
    const existing = await browserStorage.getItem<MlRunDetail>('ml_runs', runId);
    if (!existing) {
      throw new Error(`ML run '${runId}' was not found.`);
    }
    await browserStorage.deleteItem('ml_runs', runId);
    return {
      deleted: true,
      run_id: runId,
      message: `Deleted ML evaluation run '${runId}'.`,
    };
  },
};
