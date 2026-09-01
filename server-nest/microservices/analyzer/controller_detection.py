"""

----------------------------
NOTE: on representation table
- request
- created_at: insert time
- last_update: time when representation was last updated
- train_timestamp: data time at which the representation got computed
- representation: data that can be used to fully recover classifier


"""
import numpy as np
import pandas as pd
import sys

import importer.importer as importer
import classification.classification as classification
import classification.classifiers as classifiers
import classification.labels as labelwork
import classification.datagen as datagen

import measure.timing as timing

from dto.detection import DetectionRequest

EXTRA_NAN_EXCLUSION = True

def run_detection(request: DetectionRequest, use_conn=False, conn="", classifier_representation={}):
    """
    classifier_representation: saved parameters to minimize timeseries loads
    - empty == standard computation
    - full == load classifier from representation

    OUT:
    - detection dataframe
        HEADER: date | Value | labels | valid_map
        - date: datapoint time
        - Value: datapoint value
        - labels: bool: is anomaly
        - valid_map: helper bool map, used during predictions
    - classifier representation
    - detection statistics OR get stats from detection dataframe .. later

    """
    print(f"processing: {request.item_id} {request.table} metric:{request.metric}")
    #
    # LOAD DATA
    #
    #request.item_id = "performance-test"
    processed_df: pd.DataFrame = load_data(request, use_conn, conn)
    """
    # Check
    #processed_df["Value"], lx = datagen.add_step_anomalies(processed_df["Value"].to_numpy())
    """
    dataset = processed_df["Value"].astype('float')
    valid_map = processed_df["valid_map"].to_numpy()


    classifier = {} # not used, minimal representation
    labels, classifier = detection_mode_pipeline(request, dataset, valid_map)
    processed_df["labels"] = labels

    #print(processed_df.tail())


    # solves shift caused by 1 hour window for computation
    # TODO: move into labeler
    # always drop last values: algorithm uses 1 hour+ centering
    side_shift = 12
    processed_df["labels"] = labels
    if not request.detection_mode == "test-all-on":
        processed_df.drop(processed_df.tail(side_shift).index,inplace=True)
    #processed_df["labels"][-1] = True
    #print(processed_df.tail())


    try:
        processed_df.pop("valid_map")
    except:
        pass

    return processed_df, classifier


def load_perf_test_data():
    print("!!! PERF TEST DATA MODE")
    dataset = datagen.gaussian_noise(8000)
    dataset, gt_labels = datagen.add_step_anomalies(dataset)
    processed_df = pd.DataFrame.from_dict({
        "Date": list(range(len(dataset))),
        "Value": list(dataset)
    })
    print(processed_df)
    return processed_df


def load_data(request: DetectionRequest, use_conn=False, conn=""):

    if request.item_id == "performance-test":
        return load_perf_test_data()

    time_series_data = importer.collect_db_data(request.schema, request.table, request.metric, request.item_id, "bucket", use_conn, conn)
    processed_df = importer.processing_of_import(time_series_data, request.frequency, label=request.table, nan_handling="to-zero")

    # NOTE: current default
    #processed_df = processed_df.asfreq('20min')

    return processed_df

def detection_pipeline(
    dataset,
    valid_map=[],
    detection_mode="shift-basic",
    sensitivity=50
):
    classifier = {}

    if EXTRA_NAN_EXCLUSION:
        if len(valid_map) > 0:
            nan_indication = np.logical_not(valid_map)
        else:
            nan_indication =  pd.isna(dataset)
            dataset = np.nan_to_num(dataset)

    if (detection_mode=="test-all-on"):
        labels = np.ones_like(dataset, dtype=bool)
    elif (detection_mode=="experimental-shift"):
        # development, this one can change a lot
        labels = classification.step_6(dataset)
    elif (detection_mode=="test-all-off"):
        labels = np.zeros_like(dataset, dtype=bool)
    elif (detection_mode=="shift-basic"):
        labels = classification.shift_restricted(
            series=dataset,
            sensitivity=sensitivity,
            saturation_damping=True,
            apply_percentage_filter=True
        )
        #shifter = classifiers.ShiftClassifier()
        #shifter.estimate_distribution(dataset[:-10], "EMP")
        #print("CLASSIFIER VALUES:", sys.getsizeof(dataset))
        #shifter.compute_classification_map(sensitivity)
        #labels = shifter.apply(dataset)
        #classifier = shifter
    else:
        labels = []

    if EXTRA_NAN_EXCLUSION:
        EXCLUDE_INTERVAL = 24
        import copy
        modified_labels = copy.deepcopy(nan_indication)
        for i,nan_indicationx in enumerate(nan_indication):
            if i > EXCLUDE_INTERVAL+1 and i < len(nan_indication) - EXCLUDE_INTERVAL:
                if nan_indicationx:
                    for j in range(EXCLUDE_INTERVAL):
                        modified_labels[i-j] = True
                        modified_labels[i+j] = True
        labels = np.logical_and(labels, np.logical_not(modified_labels))

    return labels, classifier


def detection_mode_pipeline(
    request: DetectionRequest,
    dataset,
    valid_map
):
    """
    request: only decision
    dataset: passed to classifier

    Return:
        labels: bool[] where True == anomalous value
        classifier: not used, reasoning: save parts for future reuse
    """
    return detection_pipeline(
        dataset=dataset,
        valid_map=valid_map,
        detection_mode=request.detection_mode,
        sensitivity=request.sensitivity)
