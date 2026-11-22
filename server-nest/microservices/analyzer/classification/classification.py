"""
TODO: refactoring: move related functions to label module and distribution module

Module includes classification pipelines.
Classification pipeline is a function that combines algorithms to achieve
desired type and sensitivity of indication.
Return:
    - labels: len is the same as input series
    + optional return: dataframe with all transforamtions used to compute labels

+ label postprocess: compound labels to event log

Input:
- series: np array / list
Output:
- labels
- TODO: description
- TODO: name


NOTE: dataframe vs arrays as outputs
TODO: labels len is the same as input series len

"""

import numpy as np
import pandas as pd
from math import sqrt
import matplotlib.pyplot as plt
import copy

#import statsmodels.api as sm
#import statsmodels.graphics.tsaplots as sgt
#import statsmodels.tsa.stattools as sts
#from statsmodels.tsa.arima_model import ARIMA

import classification.classifiers as classifiers
import model.transformation as transformation

period = 12*24*7


def variance_classification_pipeline():
    pass

def peak_step(series):
    train_fraction = 1/4
    len_train = int(train_fraction*len(series))
    labels = classify_peak(series,4)

    labels_step = step_classification(series)

    labels = np.logical_or(labels_step,labels)
    return labels

def step_4(series):
    return step_classification(series, 4)

def step_6(series):
    return step_classification(series, 6)

def step_6_3(series):
    return step_classification(series, 6, 3)

def step_classification(series, interval=24, limit=4):
    series = np.nan_to_num(series)
    med_jumps = transformation.compute_delta_jump(series, rang=interval)

    #plt.figure(figsize=(8,2))
    #plt.plot(med_jumps)
    #plt.show()

    med_jumps = transformation.non_negative_peak_amplifier(med_jumps)

    median_value = np.median(med_jumps)

    unshifted_med_jumps = np.zeros_like(series)
    for i, value in enumerate(med_jumps):
        # TODO: to np
        try:
            unshifted_med_jumps[i] = med_jumps[i+int(interval/2)]
        except:
            unshifted_med_jumps[i] = median_value

    #plt.figure(figsize=(8,2))
    #plt.plot(unshifted_med_jumps)
    #plt.show()

    labels = classify_peak(unshifted_med_jumps, limit)
    return labels

def arr_for_model(a):
    # only for TSB_AD
    a = np.reshape(a, (a.shape[0],1))       # the unspecified value is inferred to be 2
    return a

def get_mad(series):
    return np.median(np.abs(np.subtract(series, np.median(series))))

def label_mad(series, level=5):
    labels = np.abs(np.subtract(series,np.median(series)))>level*get_mad(series)
    return labels

def tsb_classification(
        series,
        AD_Name='IForest',
        limit=0.8
    ):
    data = arr_for_model(np.nan_to_num(series))
    from TSB_AD.model_wrapper import run_Unsupervise_AD
    try:
        output = run_Unsupervise_AD(AD_Name, data)
        return output
        labels = output > limit
    except:
        print("FAILURE")
        labels = np.zeros_like(series, dtype=bool)

    return labels

def tsb_iforest(series):
    return tsb_model_peak_classification_pipeline(series, model="IForest")

def tsb_sub_knn(series):
    return tsb_model_peak_classification_pipeline(series, model="Sub_KNN")


def tsb_model_peak_classification_pipeline(series, model="KNN"):
    #series = transformation.differentiate_series(series)
    series = transformation.delta_point_median(series)
    series = transformation.non_negative_peak_amplifier(series)
    series = np.nan_to_num(series)
    data = arr_for_model(np.nan_to_num(series))
    labels = []
    try:
        from TSB_AD.model_wrapper import run_Unsupervise_AD
        #AD_Name = 'IForest'   # It can be replaced with any anomaly detector availale in TSB-AD
        output = run_Unsupervise_AD(model, data)
        labels = output > 0.5
    except:
        print("{model}: FAILURE")
        labels = np.zeros_like(series, dtype=bool)

    return labels

def aeon_dwt_mlead(series):
    X = np.array(series)
    labels = []
    import aeon.anomaly_detection
    #try:
    detector = aeon.anomaly_detection.DWT_MLEAD(
        start_level=1, quantile_boundary_type='percentile', quantile_epsilon=0.01
    )
    labels = detector.fit_predict(X)
    labels = labels > 20 # arbitrary value, spikes above 20 seem to be useful 1. level
    #except:
    #    print("aeon.anomaly_detection.DWT_MLEAD: Failure")
    #    labels = np.zeros_like(series, dtype=bool)
    return labels

def pca_classification_pipeline(series):
    differenced = transformation.differentiate_series(series)
    data = arr_for_model(np.nan_to_num(differenced))

    try:
        from TSB_AD.model_wrapper import run_Unsupervise_AD
        #AD_Name = 'IForest'   # It can be replaced with any anomaly detector availale in TSB-AD
        output = run_Unsupervise_AD("PCA", data)
        labels = output > 0.9
    except:
        print("FAILURE")
        labels = np.zeros_like(series, dtype=bool)

    return labels

def distribution_classification_pipeline(series_to_classify):
    pass

def peak_classification_pipeline(series, len_to_classify=6000, desired_probability=0.001, training_level=1000):
    labels_peak = []
    len_to_classify = int(len(series)*3/4)
    training_level = int(len(series)*1/4)

    distances = transformation.delta_point_median(series)
    distances = transformation.non_negative_peak_amplifier(distances)

    classifier = classifiers.DistributionClassifier(distances)

    classifier.prepare_classifier(desired_probability, dist_type="improved")
    #print("1 - prepare_classifier")

    for i in reversed(range(len_to_classify)):
        #classifier = classifiers.DistributionClassifier(distances[:-i])
        #classifier.prepare_classifier(desired_probability, dist_type="improved")
        if len(distances[:-i]) >= training_level:
            labels_peak.append(classifier.is_anomaly(distances[-i]))
        else:
            labels_peak.append(False)
    return labels_peak

def seasonal_peak_classification_pipeline(series, std_level=4, season_len=12*24, training_interval=1000):
    distances = transformation.delta_point_median(series)

    training_interval = int(1/4*len(series))

    distances = transformation.non_negative_peak_amplifier(distances)
    #distances = transformation.non_negative_peak_amplifier(distances)

    stds = transformation.get_seasonal_std(transformation.differentiate_series(series), season_len=season_len)
    stds = transformation.max_filter_central(stds,left=6,right=6)

    seasonal_means = transformation.get_seasonal_means(transformation.differentiate_series(series))
    seasonal_means = transformation.get_seasonal_means(series)

    condition = distances > np.add(np.multiply(stds,std_level), seasonal_means)

    if len(condition) > training_interval:
        condition[:training_interval].fill(False)
    else:
        condition.fill(False)

    #plt.figure(figsize=(10,2))
    #plt.plot(np.add(np.multiply(stds,std_level), seasonal_means))
    #plt.plot(stds)
    #plt.show()
    return condition

def seasonal_peak_classification_pipeline_2(series, std_level=4, season_len=12*24, training_interval=2000):
    training_interval = int(1/4*len(series))

    distances = transformation.delta_point_median(series)

    distances = transformation.non_negative_peak_amplifier(distances)
    #distances = transformation.non_negative_peak_amplifier(distances)

    #stds = transformation.get_seasonal_std(transformation.differentiate_series(series), season_len=season_len)
    #stds = transformation.get_seasonal_mad(transformation.differentiate_series(series), season_len=season_len)
    stds = transformation.get_seasonal_std(distances)
    stds = transformation.max_filter_central(stds,left=4,right=4)

    #seasonal_means = transformation.get_seasonal_means(transformation.differentiate_series(series))
    seasonal_means = transformation.get_robust_seasonal_centers(distances)

    condition = distances > np.add(np.multiply(stds,std_level), seasonal_means)

    if len(condition) > training_interval:
        condition[:training_interval].fill(False)
    else:
        condition.fill(False)

    #plt.figure(figsize=(10,2))
    #plot_labels(condition)
    #plt.plot(np.add(np.multiply(stds,std_level), seasonal_means))
    #plt.plot(distances)
    #plt.show()
    return condition

def classify_peak_old(series, std_level=3.5, training_interval=2000):
    training_interval = int(1/4*len(series))

    distances = transformation.delta_point_median(series)
    distances = transformation.non_negative_peak_amplifier(distances)

    differenced = transformation.differentiate_series(series)

    #plt.figure(figsize=FIGSIZE)
    #plt.plot(distances)
    #plt.show()
    #stds = transformation.std_to_point(differenced)
    z_score = np.divide(distances, np.std(differenced))
    #z_score = np.divide(distances, stds)
    labels = z_score > std_level

    #plt.figure(figsize=FIGSIZE)
    #classification.plot_labels(labels)
    #plt.plot(z_score)
    #plt.show()

    if len(labels) > training_interval:
        labels[:training_interval].fill(False)
    else:
        labels.fill(False)

    return labels

def classify_peak(series, std_level=4.5):
    training_interval = int(1/4*len(series))

    distances = transformation.delta_point_median(series)
    distances = transformation.non_negative_peak_amplifier(distances)

    differenced = transformation.differentiate_series(series)

    #plt.figure(figsize=FIGSIZE)
    #plt.plot(distances)
    #plt.show()
    stds = transformation.std_to_point(differenced)
    #z_score = np.divide(distances, np.std(differenced))

    for i, value in enumerate(stds):
        if value == 0:
            stds[i] = 1

    z_score = np.divide(distances, stds)

    labels = z_score > std_level

    differenced = transformation.differentiate_series(series)

    #plt.plot(z_score)
    #plt.axhline(std_level)
    #plt.show()

    if len(labels) > training_interval:
        labels[:training_interval].fill(False)
    else:
        labels.fill(False)

    return labels

def classify_peak_3(series):
    return classify_peak_old(series, 3)

def classify_peak_5(series):
    return classify_peak_old(series, 5)

def classification_pipeline(series, len_to_classify=4000, desired_probability=0.005):
    """
    Computations for selected classifiers.
    TODO: composite class / classifier pipeline class
    """
    len_to_classify = int(3/4*len(series))
    training_level = len(series) - len_to_classify

    labels_peak = []
    #--------------------------------------------------------------------------
    # 1: Peak based
    #--------------------------------------------------------------------------
    labels_peak_part = peak_classification_pipeline(series, len_to_classify, desired_probability, training_level)

    for i in reversed(range(len(series)-len_to_classify)):
        labels_peak.append(False)
    for val in labels_peak_part:
        labels_peak.append(val)
    #--------------------------------------------------------------------------
    # 2: Step based
    #--------------------------------------------------------------------------
    labels_med = []
    med_jumps = []

    # Transform
    med_jumps = transformation.compute_delta_jump(series, rang=12)
    med_jumps = transformation.non_negative_peak_amplifier(med_jumps)
    #med_jumps_dif = np.abs(transformation.differentiate_series(med_jumps))

    # Train
    train_series = med_jumps#[:-len_to_classify]
    classifier_med = classifiers.DistributionClassifier(train_series)
    classifier_med.prepare_classifier(desired_probability, dist_type="improved")

    for i in reversed(range(len(series)-len_to_classify)):
        labels_med.append(False)

    for i in reversed(range(len_to_classify)):

        ## NOTE: only one for now
        classification_series = [ med_jumps[-i] ]

        # Evaluation
        for point_to_check in classification_series:
            if len(train_series) >= training_level:
                labels_med.append(classifier_med.is_anomaly(point_to_check))
            else:
                labels_med.append(False)

    #--------------------------------------------------------------------------
    # 3: Variance based
    #--------------------------------------------------------------------------
    #timer.restart("3: Variance based")
    #labels_std = []
    #win_stds = transformation.std_transform(series)
    #
    #classifier = classifiers.DistributionClassifier(win_stds[:-len_to_classify])
    #classifier.prepare_classifier(desired_probability, dist_type="basic")
    #
    #for i in reversed(range(len_to_classify)):
    #    if len(win_stds[:-i]) >= training_level:
    #        labels_std.append(classifier.is_anomaly(win_stds[-i]))
    #    else:
    #        labels_std.append(False)

    #--------------------------------------------------------------------------
    #timer.stop()
    #timer.summary()
    combined_labels = np.logical_or(labels_peak,labels_med)

    return combined_labels


def get_seasonal_data(series, season_len=12*24):
    #season_len = 12*24
    seasonality = transformation.get_robust_seasonal_centers(series, season_len)
    seasonality = seasonality[-season_len:]
    seasonal_data = np.array([])
    for i in range(int(len(series)/season_len)+1):
        seasonal_data = np.concatenate([seasonal_data, seasonality])
    seasonal_data = seasonal_data[-len(series):]
    return seasonal_data

def shift_restricted_damping(
        series,
        sensitivity=50,
        selection_range=12,
        selection_ratio=7,
        use_extra_filter=False,
        saturation_damping=True
    ):
    return shift_restricted(
        series,
        sensitivity=sensitivity,
        selection_range=selection_range,
        selection_ratio=selection_ratio,
        use_extra_filter=use_extra_filter,
        saturation_damping=True
    )

def shift_restricted_damping_filter(
        series,
        sensitivity=50,
        selection_range=12,
        selection_ratio=7,
        use_extra_filter=False,
        saturation_damping=True
    ):
    return shift_restricted(
        series,
        sensitivity=sensitivity,
        selection_range=selection_range,
        selection_ratio=selection_ratio,
        use_extra_filter=use_extra_filter,
        saturation_damping=True,
        apply_percentage_filter=True
    )

def shift_restricted_20(
        series,
        sensitivity=20,
        selection_range=12,
        selection_ratio=7,
        use_extra_filter=False,
        saturation_damping=True
    ):
    return shift_restricted(
        series,
        sensitivity=sensitivity,
        selection_range=selection_range,
        selection_ratio=selection_ratio,
        use_extra_filter=use_extra_filter,
        saturation_damping=True,
        apply_percentage_filter=True
    )

def shift_restricted(
        series,
        sensitivity=50,
        selection_range=12,
        selection_ratio=7,
        use_extra_filter=False,
        saturation_damping=False,
        apply_percentage_filter=False
    ):

    # limit = limit_factor * std
    limit_factor = 1+(100-sensitivity)/10

    #
    # Transformations
    #
    # Create base series
    transformed_series = transformation.shift_delta_groups(series, base_range=selection_range*selection_ratio, selection_range=selection_range)
    transformed_series = np.nan_to_num(transformed_series)

    # Create deseasoned series = -7d, -1d
    transformed_daily_season = get_seasonal_data(transformed_series, season_len=12*24)
    deseasoned_transformed_series = np.abs(np.subtract(transformed_series, transformed_daily_season))
    transformed_series = deseasoned_transformed_series
    transformed_series = np.nan_to_num(transformed_series)
    transformed_weekly_season = get_seasonal_data(transformed_series, season_len=12*24*7)
    transformed_series = np.abs(np.subtract(transformed_series, transformed_weekly_season))

    second = transformation.non_negative_peak_amplifier(transformed_series)

    # Acts as additional max filter: only max values
    extrema_count = int(3+len(series)/1000)
    extrema_labels = np.zeros_like(series)
    if extrema_count == 0:
        return extrema_labels
    ind = np.argpartition(second, -extrema_count)[-extrema_count:]

    for i in ind:
        extrema_labels[i] = True

    std_transformed = np.std(transformation.differentiate_series(transformed_series))
    limit = limit_factor*std_transformed

    sensitivity_factor = (sensitivity-50<0)*abs(sensitivity - 50)/5
    # classifier reacts to value drift, following applies minimal drift criterion
    if apply_percentage_filter:
        if limit < np.nanmean(series)*(0.1+sensitivity_factor):
            limit = np.nanmean(series)*(0.1+sensitivity_factor)

    labels_limit = np.where(second<limit,False,True)
    labels = np.logical_and(labels_limit,extrema_labels)

    #
    # label placement correction, label spread
    #
    labels = np.concatenate((np.zeros_like(labels)[:selection_range], labels))[:-selection_range]

    if use_extra_filter:
        diff_series = transformation.differentiate_series(series)
        simple_labels = np.where(diff_series<2*np.std(diff_series),False,True)
        filter_range = int(selection_range/2)
        simple_labels = np.concatenate((np.zeros_like(simple_labels)[:filter_range], simple_labels))[:-filter_range]

        for i,label in enumerate(simple_labels):
            if i > selection_range+1:
                if label:
                    for j in range(selection_range):
                        simple_labels[i-j] = True

        labels = np.logical_and(labels,simple_labels)

    # this is workaround
    modified_labels = copy.deepcopy(labels)
    for i,label in enumerate(labels):
      if i > selection_range+1 and i < len(labels) - selection_range:
        if label:
          for j in range(selection_range):
            modified_labels[i-j] = True
            modified_labels[i+j] = True
    labels = modified_labels


    if saturation_damping:
        import classification.damping as damping
        #plt.figure(figsize=(10,2))
        #plt.plot(second)
        #plt.show()

        #secondary_labels = damping.window_saturation_criterion(
        #    second,
        #    _saturation_limit=8,
        #    _saturation_interval=4000
        #)

        secondary_labels = damping.minimal_saturation_criterion(
            second,
            saturation=8,
            lookback=4000
        )

        #plt.figure(figsize=(10,2))
        #plt.plot(secondary_labels)
        #plt.show()
        #plt.figure(figsize=(10,2))
        #plt.plot(labels)
        #plt.show()

        labels = np.logical_and(labels,secondary_labels)
        #plt.figure(figsize=(10,2))
        #plt.plot(labels)
        #plt.show()

    modified_labels = copy.deepcopy(labels)
    for i,label in enumerate(labels):
      if i > selection_range+1 and i < len(labels) - selection_range:
        if label:
          for j in range(selection_range):
            modified_labels[i-j] = True
            modified_labels[i+j] = True
    labels = modified_labels

    return labels

# perf check only
def shift_restricted_nofilter(
        series,
        sensitivity=50,
        selection_range=12,
        selection_ratio=7,
        use_extra_filter=False):
    return shift_restricted(
        series,
        sensitivity=sensitivity,
        selection_range=selection_range,
        selection_ratio=selection_ratio,
        use_extra_filter=False
    )


def plot_labels(logical_labels, color='silver', lbl="", lw=1):
    graph_labeled = False
    for j, label in enumerate(logical_labels):
        if label:
            if graph_labeled or lbl=="":
                plt.axvline(x = j, color=color, lw=lw, linestyle = '-')
            else:
                plt.axvline(x = j, color=color, lw=lw, linestyle = '-', label=lbl)
                graph_labeled = True


def plot_coordinate_labels(label_x, logical_labels, color='silver', lbl="", lw=1):
    graph_labeled = False
    for j, label in zip(label_x, logical_labels):
        if label:
            if graph_labeled or lbl=="":
                plt.axvline(x = j, color=color, lw=lw, linestyle = '-')
            else:
                plt.axvline(x = j, color=color, lw=lw, linestyle = '-', label=lbl)
                graph_labeled = True


def get_labels(splits):
    """
    This is test of label aggregation rules.
    """

    difs = []
    final_labels = []
    import models


    def window_smoother(series, window_len=6):
        deviations = []
        #for i in range(window_len):
        #    window_selection = series[:i-1]
        #    window_std = np.mean(window_selection)
        #    deviations.append(window_std)
        for i in range(len(series)-window_len):
            window_selection = series[i:i+window_len]
            window_std = np.mean(window_selection)
            deviations.append(window_std)
        return deviations

    for i, split in enumerate(splits):
        mod_series = models.Series(split)
        mod_series.make_differenced_series()
        difs.append(mod_series.differenced.series)

    label_counts = []
    label_counts_4 = []
    label_counts_2 = []
    label_counts_normal = []


    for i, split in enumerate(splits):
        series = splits[:i]
        dif_series = difs[:i]

        smoothed = window_smoother(series)
        smoothed_split = window_smoother(split)
        smoothed_difs = window_smoother(dif_series)

        series_to_use = series

        # prepare classification parameters
        (means, std_errs) = prepare_mean_and_std(series_to_use)
        (centers, c_errs) = prepare_center_and_std(series_to_use)
        (difs_means, difs_std_errs) = prepare_mean_and_std(difs[:i])
        (difs_means_c, difs_std_errs_c) = prepare_center_and_std(difs[:i])

        ################
        # LABELS
        ################
        simple_labels = mean_classifier(means, std_errs, split)
        simple_labels_x = mean_classifier(means, std_errs, split, width = 3)


        simple_labels = mean_classifier(difs_means, difs_std_errs, difs[i], width=3)
        simple_labels = mean_classifier(difs_means_c, difs_std_errs_c, difs[i], width=3)
        simple_labels_4 = mean_classifier(difs_means, difs_std_errs, difs[i], width=4)

        label_counts_2.append(np.sum(simple_labels)/len(split))
        label_counts_4.append(np.sum(simple_labels_4)/len(split))
        label_counts_normal.append(np.sum(simple_labels_x)/len(split))

        if (i<4):
            simple_labels = np.zeros_like(simple_labels)
        final_labels.append(simple_labels)

    return final_labels


# remove uncorrelated singular events
def prepare_mean_and_std(samples: np.ndarray, interval=12*24, batch_size=1):
    """
    For set of evenly sized samples computes by interval std and mean.
    - interval: seasonality
    - sample_size: number of neightbouring points to use in batch
    """
    std_errs = []
    means = []

    samples = np.array(samples)

    for i in range(samples.shape[-1]):
        samps = []
        for batch_index in range(batch_size):
            samps.append(samples.T[(batch_index+i)%(interval)])

        batch = np.concatenate(samps)
        means.append(np.median(batch))
        std_errs.append(np.std(batch))

    means = np.array(means)
    std_errs = np.array(std_errs)
    return (means, std_errs)



def prepare_center_classifier(series, interval, batch_size=6):
    """
    Compute baseline and allowed band from series.
    """
    split_points = np.arange(1, int(series.size / interval +1 ))*int(interval)
    #splits = np.array(np.split(series, split_points)[:-1])

    #series = np.array(differentiate_series(series))
    dif_splits = np.array(np.split(series, split_points)[:-1])

    (difs_means, difs_std_errs) = prepare_mean_and_std(dif_splits, interval, batch_size=batch_size)

    return difs_means, difs_std_errs

def prepare_center_and_std(samples, period = period):
    """
    For set of evenly sized samples computes by period std and mean
    """
    std_errs = []
    centers = []

    # Preparation of classifier
    for i in range(0,period):
        on_point = []

        for split in samples:
            on_point.append(split[i])

        highers = np.array(on_point).flatten() > np.median(on_point)
        highers_differences = np.array(on_point).flatten()[highers]
        x = abs(highers_differences.flatten())**2
        std = sqrt(np.mean(x))

        centers.append(np.median(on_point))
        std_errs.append(std)

    centers = np.array(centers)
    std_errs = np.array(std_errs)

    return (centers, std_errs)


def mean_classifier(means, std_errs, split, width=3):
    """
    Function labels seasonally splitted data based on
    | value - expected_mean | > std * width

    """
    means = np.array(means)
    std_errs = np.array(std_errs)
    split = np.array(split)

    labels = []
    for i, value in enumerate(split):
        if value < means[i] - std_errs[i]*width:
            labels.append(True)
            #labels.append(True)
        elif value > means[i] + std_errs[i]*width :
            labels.append(True)
        else:
            labels.append(False)
    return labels

def classify_upper_positive(centers, std_errs, split, width = 3 ):
    """Use prepared expectations on one sample to return labels of
    points that do not match criterion.
    Width*std_errs of +- band around centers by point

    NOTE: error bands are symmetrical, expects gaussian distribution
    => change to Poisson/fit from data
    """
    labels = []

    for i, value in enumerate(split):
        if value > centers[i] + std_errs[i]*width:
            labels.append(True)
        else:
            labels.append(False)

    return labels


#--------------------------------------------------------------------------------
# Functions to estimate distributions and probability
# TODO: move to it own module
#--------------------------------------------------------------------------------

def compute_probability_level_histogram(input_histogram, prob_level=0.01):
    # input histogram vals must be integers
    # TODO: smoothen input and change algorithm
    input_histogram = np.array(input_histogram)
    total = np.sum(input_histogram)

    cummulative = 0
    probs = 0
    i = 0

    while(probs<prob_level):
        i += 1
        condition = input_histogram == i
        cummulative += condition.sum()*i
        probs = cummulative/total

    result_number = i-1
    #print(f"Probability {probs*100}% achieved at i={i} with total {total} and max {np.max(input_histogram)}")
    return result_number, probs

def compute_probability_level_distribution(input_distribution, prob_level=0.01):
    # input histogram vals must be integers
    # TODO: smoothen input and change algorithm
    input_distribution = np.array(input_distribution)
    total = np.sum(input_distribution)

    cummulative = 0
    probs = 0
    i = 0

    # TODO: delta responsive to min(input_distribution)
    delta = 0.001

    condition = np.zeros_like(input_distribution, dtype=bool)
    while(probs<prob_level):
        i += 1
        condition = input_distribution <= i*delta
        cummulative = input_distribution[condition].sum()
        probs = cummulative/total

    if i > 0:
        condition = input_distribution <= (i)*delta
    else:
        condition = np.zeros_like(input_distribution, dtype=bool)

    result_number = i
    #print(probs)
    return condition, result_number, probs


def compute_probability_level_right(series, prob_level=0.01):
    # input histogram vals must be integers
    # TODO: smoothen input and change algorithm
    probs = 0
    i = 0

    #plt.plot(series)
    series = np.convolve(series,np.hamming(50), 'same')
    #plt.plot(series)
    #plt.show()

    prob_func = transformation.integrate_series(series)

    prob_func = np.divide(prob_func, sum(series))

    #plt.plot(prob_func)

    #prob_func = transformation.smooth_transform(prob_func)
    prob_func[-1] = 1

    #plt.plot(prob_func)
    while(probs<(1-prob_level)):
        i += 1
        #print(i)
        probs = prob_func[i]
        #print(i, probs, 1-prob_level)


    #print(i, probs)
    result_number = i
    #plt.axvline(x=i)
    #plt.show()
    #print(result_number, probs)
    #print(f"Probability {probs*100}% achieved at i={i} with total {total} and max {np.max(input_histogram)}")
    return result_number, probs


"""

EXAMPLE CODE:

    distances = []
    labels_new = []
    desired_probability = 0.002
    for i, value in enumerate(series):
        classifier = MedianDeviationClassifier(series[:i])
        classifier.compute_level(rang=50)
        mad_dist = classifier.get_distance(value)
        distances.append(mad_dist)

        classifier = DistributionClassifier(distances[:i])
        classifier.compute_level(desired_probability, dist_type="non-negative")
        labels_new.append(classifier.is_anomaly(mad_dist))

    plt.plot(classifier.histogram[0], color="b")
    plt.show()

    plt.figure(figsize=FIGSIZE)
    plt.plot(distances)
    plt.show()

    plt.figure(figsize=FIGSIZE)
    classification.plot_labels(labels_new,color="red", lbl=f"{100*sum(labels_new)/len(labels_new):.2f}% ({sum(labels_new)}/{len(labels_new)})")
    plt.plot(series)
    plt.legend()
    plt.show()
"""
class MedianDeviationClassifier:
    def __init__(self, series):
        self.series = np.nan_to_num(series)

    def compute_level(self, rang=50):
        # probability in [0,1]
        if len(self.series>rang):
            self.median = np.median(self.series[-rang:])
        else:
            self.median = np.median(self.series)

        #distribution_classifier = DistributionClassifier(self.series)
        #distribution_classifier.compute_level()

    def get_distance(self, measurement):
        distance = abs(np.subtract(self.median,measurement))
        return distance


##############
# experimental
##############
#from scipy.optimize import curve_fit
#from scipy.special import factorial
#from scipy.stats import poisson
#from scipy.stats.distributions import chi2
#
#
#
#
#from TSB_AD.model_wrapper import run_Unsupervise_AD
#def arr_for_model(a):
#  a = np.reshape(a, (a.shape[0],1))       # the unspecified value is inferred to be 2
#  #print(a.shape)
#  return a
##############################################################
#data = arr_for_model(series)
#from TSB_AD.model_wrapper import run_Unsupervise_AD
#try:
#    AD_Name = 'IForest'   # It can be replaced with any anomaly detector availale in TSB-AD
#    AD_Name = 'NORMA'
#    output = run_Unsupervise_AD(AD_Name, data)
#    plt.figure(figsize=FIGSIZE)
#    plt.plot(output)
#    plt.show()
#except:
#    print("ERROR")
##############################################################
#
####################################################
#from sklearn.cluster import KMeans
#plt.scatter(distances, win_stds)
#plt.show()
#x = distances
#x = np.nan_to_num(x, np.median(x))
#y = win_stds
#y = np.nan_to_num(y, np.median(y))
#data = list(zip(x, y))
#kmeans = KMeans(n_clusters=4)
#kmeans.fit(data)
#print(kmeans.labels_)
## CLASSIFICATION by K means
#plt.scatter(x, y, c=kmeans.labels_)
#plt.show()
#plt.figure(figsize=FIGSIZE)
#plt.plot(kmeans.labels_)
#plt.show()
####################################################

