"""
What are valuable metrics of classifier usefulness?
- If we have labeled dataset with labels array named labels_ground_truth,
  and algorithm result on series with labels named labels_computed then:
  - count matches:
    - accurate anomaly: true-true   - match_true(labels_ground_truth, labels_computed)
    - missed:           true-false  - match_true(labels_ground_truth, NOT labels_computed)
    - false positives:  false-true  - match_true(NOT labels_ground_truth, labels_computed)
    - accurate normal:  false-false - match_true(NOT labels_ground_truth, NOT labels_computed)


TODO: use all standard metrics
TODO: monte-carlo: labled loads from datagen - seed based
TODO: add final singular alert triggers

"""
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from multiprocessing import Pool
import random

import classification.datagen as datagen
import classification.classification as classification
import classification.labels as labelwork

import time


def non(labels):
    return [not element for element in labels]


def evaluate_label_accuracy(labels_ground_truth, labels_algorithm):
    """
    Complete check of matches ground truth vs detected labels
    """
    tt_match = count_label_true_matches(labels_ground_truth, labels_algorithm)
    tf_match = count_label_true_matches(labels_ground_truth, non(labels_algorithm))
    ft_match = count_label_true_matches(non(labels_ground_truth), labels_algorithm)
    ff_match = count_label_true_matches(non(labels_ground_truth), non(labels_algorithm))

    return tt_match, tf_match, ft_match, ff_match


def count_label_true_matches(labels_a, labels_b):
    """
    Function expects same sized arrays of boolean.
    """
    return np.sum(np.logical_and(labels_a, labels_b))


def process_dataframe_series(payload):
    sample_name             = payload["sample_name"]
    series                  = payload["data"]
    classification_function = payload["classification_function"]
    compound                = payload["compound"]
    compound_interval       = payload["compound_interval"]
    debug_print             = payload["debug_print"]
    debug_plot              = payload["debug_plot"]
    use_sensitivity         = payload["use_sensitivity"]
    sensitivity             = payload["sensitivity"]

    series = np.nan_to_num(series,0)

    benchmark_type = 'step'
    if (benchmark_type=='step'):
        series, gt_labels = datagen.add_step_anomalies(series)
    elif (benchmark_type=='default'):
        series, gt_labels = datagen.add_anomalies(series)
    else:
        print(f"Unknown benchmark_type: {benchmark_type}")
        return

    time_delta = time.perf_counter()

    if use_sensitivity:
        labels = classification_function(series, sensitivity=sensitivity)
    else:
        labels = classification_function(series)

    time_delta = time.perf_counter() - time_delta

    SPREAD_GT_LABELS = True
    if SPREAD_GT_LABELS:
        import copy
        selection_range = 12
        modified_labels = copy.deepcopy(gt_labels)
        for i,label in enumerate(gt_labels):
          if i > selection_range+1 and i < len(gt_labels) - selection_range:
            if label:
              for j in range(selection_range):
                modified_labels[i-j] = True
                modified_labels[i+j] = True
        gt_labels = modified_labels

    if debug_plot:
        plt.figure(figsize=(10,5))
        classification.plot_labels(labels)
        plt.plot(series)
        plt.show()

    if compound:
        gt_labels = labelwork.compound_labels(gt_labels,compound_interval)
        labels = labelwork.compound_labels(labels,compound_interval)

    tt_match, tf_match, ft_match, ff_match = evaluate_label_accuracy(gt_labels, labels)

    acc = (tt_match + ff_match)/len(gt_labels)

    ppv = 0
    if tt_match != 0:
        tt_match / (tt_match + ft_match)

    ttp = tt_match/np.sum(gt_labels)
    tfp = tf_match/np.sum(gt_labels)
    ftp = ft_match/np.sum(np.logical_not(gt_labels))
    ffp = ff_match/np.sum(np.logical_not(gt_labels))

    if debug_print:
        print(f"running: {sample_name}")
        print("TT:  ", tt_match)
        print("FT:  ", ft_match)
        print("ACC: ", acc)
        print("PPV: ", ppv)

    result = {
        'ttp': ttp,
        'tfp': tfp,
        'ftp': ftp,
        'ffp': ffp,
        'ppv': ppv,
        'acc': acc,
        'time': time_delta
    }

    return result


def evaluate_classifier(
        classification_function,
        debug_plot=False,
        parallel_run=False,
        compound=False,
        compound_interval=24,
        input_df=pd.DataFrame(),
        sample_size=100,
        benchmark_type='default',
        timers=True,
        benchmark_dataset='vm', # create dataset iterator instead of passed df (?)
        sensitivity=50,
        use_sensitivity=False
    ):
    """
    Runs detection on provided dataframe.
    Raw time series are modified accordingly.
    to benchmark_type and classified through
    passed classification_function.

    Return: classification quality metrics.

    TODO: performance on dataset type
    TODO: no-alert benchmarks
    TODO: add different raw data methods - CPU, Capacity, Artificial ...
    TODO: add parameter: anomaly type - none, peak, step, aberrant, off_interval, maxed_out_interval...
    TODO: return better datastructure than tuple - return ClassifierPerfResult() directly?
    TODO: payload type
    TODO: better payload data handling - ref?

    # NOTE: payload is not ideal: large object for serialization

    """
    evaluation = {
        "tt_matches": [],
        "tf_matches": [],
        "ft_matches": [],
        "ff_matches": [],
        "time": []
    }

    payloads = []

    #for sample_name in input_df.columns[50:150]:
    for i in range(sample_size):
        random_sample_name = input_df.columns[random.randint(0, len(input_df.columns)-1)]
        payload = {
            "sample_name": random_sample_name,
            "data": np.array(input_df[random_sample_name]),
            "classification_function": classification_function,
            "compound": compound,
            "compound_interval": compound_interval,
            "debug_print": False,
            "debug_plot": debug_plot,
            "timers": True,
            "sensitivity": sensitivity,
            "use_sensitivity": use_sensitivity,
        }
        payloads.append(payload)

    responses = []

    start_time = time.perf_counter()

    if parallel_run:
        with Pool(8) as pool:
            responses = pool.map(process_dataframe_series, payloads)
    else:
        for payload in payloads:
            responses.append(process_dataframe_series(payload))

    # total (parallelized)
    evaluation["total_time"] = time.perf_counter() - start_time

    for response in responses:
        evaluation["tt_matches"].append(response['ttp'])
        evaluation["tf_matches"].append(response['tfp'])
        evaluation["ft_matches"].append(response['ftp'])
        evaluation["ff_matches"].append(response['ffp'])
        evaluation["time"].append(response['time'])

    return evaluation


class ClassifierPerfResult():
    def __init__(self, name, evaluation):
        self.name = name
        self.tt_matches = evaluation["tt_matches"]
        self.tf_matches = evaluation["tf_matches"]
        self.ft_matches = evaluation["ft_matches"]
        self.ff_matches = evaluation["ff_matches"]

        self.ptime = evaluation["time"]
        self.total_time = evaluation["total_time"]

        self.point_count = 0


class ClassifierPerfResultsHandler():
    def __init__(self):
        self.results = []

    def add(self, result: ClassifierPerfResult):
        self.results.append(result)

    def create_description(self, point_count=0):
        # TODO: alert trigger count - reference value
        self.description =  pd.DataFrame()
        for result in self.results:
            self.description = pd.concat([
                self.description,
                pd.DataFrame({
                    "Name"  : [result.name],
                    "Total Time": [result.total_time],
                    "Mean pTime": [np.average(result.ptime)],
                    "TT MED": [np.median(result.tt_matches)],
                    #"TF MED": [np.median(result.tf_matches)],
                    "FT MED": [np.median(result.ft_matches)],
                    #"FF MED": [np.median(result.ff_matches)],
                    "TT AVG": [np.average(result.tt_matches)],
                    #"TF AVG": [np.average(result.tf_matches)],
                    "FT AVG": [np.average(result.ft_matches)],
                    #"FF AVG": [np.average(result.ff_matches)],
                    "FT ALRT EST AVG":[np.ceil(np.average(result.ft_matches)*point_count)],
                    "FT ALRT EST MEDIAN":[np.ceil(np.median(result.ft_matches)*point_count)],
                }),
            ])

    def describe(self, point_count=0):
        self.create_description()
        print(self.description)

    def plot(self, label="Anomaly matches: ground truth vs. detector"):
        GRID_COLOR="grey"
        GRID_LINESTYLE=":"

        PCT_ALPHA=0.3
        PCT_LINEWIDTH=0.3

        plt.figure(figsize=(20,12))

        plt.suptitle(label, fontsize="x-large")
        plt.suptitle(label)
        plt.rc('grid', linestyle=GRID_LINESTYLE, color=GRID_COLOR)

        # positive matches
        plt.subplot(2, 2, 1)
        plt.title("true-true == anomaly matched")
        plt.axhline(1,c="r", label="ideal")
        for result in self.results:
            plt.axvline(x=int(0.1*len(result.ft_matches)), alpha=PCT_ALPHA, linewidth=PCT_LINEWIDTH)
            plt.plot(np.sort(result.tt_matches), label=result.name)
            plt.grid(True)
        plt.legend(loc="lower right")

        # missed anomalies
        plt.subplot(2, 2, 2)
        plt.title("true-false == anomaly missed")
        plt.axhline(0,c="r", label="ideal")
        for result in self.results:
            plt.axvline(x=int(0.9*len(result.ft_matches)), alpha=PCT_ALPHA, linewidth=PCT_LINEWIDTH)
            plt.plot(np.sort(result.tf_matches), label=result.name)
            plt.grid(True)
        plt.legend(loc="upper left")

        #false positives
        plt.subplot(2, 2, 3)
        plt.title("false-true == false positive")
        plt.axhline(0,c="r", label="ideal")
        for result in self.results:
            plt.axvline(x=int(0.9*len(result.ft_matches)), alpha=PCT_ALPHA, linewidth=PCT_LINEWIDTH)
            plt.plot(np.sort(result.ft_matches), label=result.name)
            plt.grid(True)
        plt.legend(loc="upper left")

        #false match
        plt.subplot(2, 2, 4)
        plt.title("false-false == non-anomaly match")
        plt.axhline(1,c="r", label="ideal")
        for result in self.results:
            plt.axvline(x=int(0.1*len(result.ft_matches)), alpha=PCT_ALPHA, linewidth=PCT_LINEWIDTH)
            plt.plot(np.sort(result.ff_matches), label=result.name)
            plt.grid(True)
        plt.legend(loc="lower right")

        plt.show()

