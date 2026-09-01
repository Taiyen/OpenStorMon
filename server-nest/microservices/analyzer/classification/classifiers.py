"""
Each type of production classification should have its own classifier.


Prepared classifiers:
---------------------
- ShiftClassifier
*NOTE: pipelines are in classification module


Concepts to consider:
---------------------
- mute criterion: strenghten criterium to detect values with lower score than last found
    = self modulation of sensitivity
- label expansion: increase interval for comparison
- prepared series/situations
- final benchmarking criterion
    = in x% of detection samples is the result abc...
    = true/false only
    = criterion to evaluate model as fit for production
- changepoint detection
- bagging, seasonal deltas to vect
- pattern checks


Classifier class notes:
-----------------------
- stages:
    - init
    - train
    - calibrate
    - apply
- TODO: add minimal trained parameter representation for faster loads
    - should equate to precomputed stages init+train
    - must exist for each classifier (?)
    -> must be inverse
    -> must have identifier

"""
import numpy as np
import statistics

import classification.classification as classification
import model.transformation as transformation
from typing import Union


def sensitivity_to_probability(sensitivity):
    # TODO: reasonable transormation 1,100 -> starting log-like to linear calibration curve
    # NOW: values for development, must be stable in the future
    return 1/(100*(102-sensitivity))


class ShiftClassifier:
    def __init__(self):
        """
        Approach based on stages makes tracking, evaluation and development easier.
        Classifier algorithms might not be always simple to modify into shared stages
        (-> TODO: base classifier class)
        Stages:
        - init
        - estimate_distribution: ~train
            - transform data
            - estimate distribution from data
        - compute_classification_map: ~calibrate
            - use distribution to find coordinates with lowest probabilities
            - all coordinates in zone with lowest probability below sensitivity level are marked as True
            - result is classification map object
        - apply:
            - use prepared classification map to generate labels for new data

        """
        self.distribution = np.array([[],[]])
        self.distribution_ready = False

        self.map = np.array([],[])
        self.map_ready = False

    def load_from_saved_representation(self):
        self.get_representation()

        self.distribution = ShiftClassifier.estimate_from_histogram(self.histogram)

        pass

    def get_representation(self):
        #if self.distribution_ready:
        #    print(self.distribution)

        pass
 
    @staticmethod
    def transformation_pipeline(data: np.ndarray) -> np.ndarray:
        """
        """
        transformed_data = transformation.shift_delta_groups(data,base_range=12*2, selection_range=12*2)
        #transformed_data = transformation.compute_delta_jump(data,24)
        #transformed_data = transformation.non_negative_peak_amplifier(transformed_data)

        # minimal amount of datapoints
        minimal_len = 1000
        if (len(transformed_data)>minimal_len):
            transformed_data[:minimal_len] = np.multiply(
                statistics.mode(transformed_data[:minimal_len]),
                np.ones_like(transformed_data[:minimal_len])
            )

        return transformed_data

    @staticmethod
    def estimate_distribution_from_histogram(histogram):
        """
        """
        #distribution = np.convolve(histogram[0],np.hanning(1000), 'same')
        distribution = np.convolve(histogram[0],np.bartlett(10), 'same')
        #distribution = np.convolve(distribution,np.bartlett(100), 'same')
        distribution = np.convolve(distribution,np.bartlett(10), 'same')
        distribution = np.divide(distribution, np.sum(distribution))
        distribution = np.array([histogram[1][:-1],distribution])

        return distribution

    def estimate_distribution(self, data, method='EMP'):
        """
        TODO: Distribution class
        Distribution estimation method must be selected with respect to transformation.
        method:
        - EMP: straightforward estimation of distribution, multimodal should be covered, singular extremes covered
        - KDE: kernel density estimation
        - TODO: FIT: estimate analytical distribution

        """
        self.transformed_data = ShiftClassifier.transformation_pipeline(data)
        self.transformed_data = np.nan_to_num(self.transformed_data)

        self.transformed_data_dropped = self.transformed_data#transformation.drop_past_extremes(self.transformed_data)

        #minimal_len = 1000
        #if (len(self.transformed_data_dropped)>minimal_len):
        #    self.transformed_data_dropped[:minimal_len] = np.multiply(statistics.mode(self.transformed_data_dropped[:minimal_len]), np.ones_like(self.transformed_data_dropped[:minimal_len]))

        self.histogram_bins = 10000
        self.estimation_method = method

        if method == 'EMP':
            self.histogram = np.histogram(
                self.transformed_data_dropped,
                bins=self.histogram_bins,
                range=(np.min(self.transformed_data_dropped),np.max(self.transformed_data_dropped)+np.std(self.transformed_data_dropped))
            )

            self.distribution = ShiftClassifier.estimate_distribution_from_histogram(self.histogram)

            self.distribution_ready = True
            self.map_ready = False
            # TODO: as simple dict, pass null keys = 0, compress...
            self.representation = {
                'method': 'EMP',
                'data': self.histogram
            }
        #elif method == 'KDE':
        #    from scipy import stats
        #    kde = stats.gaussian_kde(self.transformed_data_dropped, bw_method='silverman')
        #    x = np.linspace(self.transformed_data_dropped.min(), self.transformed_data_dropped.max(), self.histogram_bins)
        #    self.distribution = np.array([x, kde(x)])
        #
        #    self.distribution_ready = True
        #    self.map_ready = False


    def compute_classification_map(self, sensitivity, method='lprob-side'):
        """

        """
        if not self.distribution_ready:
            print("Cannot compute classification map. Distribution is not estimated.")
            self.map_ready = False
            return

        probability_level = sensitivity_to_probability(sensitivity)

        if method == 'lprob':
            limit_index = np.sum(np.cumsum(np.sort(self.distribution[1])) <= probability_level)
            self.applied_prob_level = probability_level
            classification_map = self.distribution[1] <= np.sort(self.distribution[1])[limit_index]
            self.map = np.array([self.distribution[0], classification_map])
            self.map_ready = True
        elif method == 'lprob-side':
            limit_index = np.sum(np.cumsum(self.distribution[1][::-1]) <= probability_level)
            self.applied_prob_level = probability_level
            classification_map = [i >= (len(self.distribution[1])-limit_index) for i in range(len(self.distribution[1]))]
            print(classification_map[:5])
            print(classification_map[-10:])
            self.map = np.array([self.distribution[0], classification_map])
            self.map_ready = True


    def directly_apply(self, data):
        classification_map = self.map[1]
        classification_map = np.append(classification_map, True)
        labels = [classification_map[index] for index in np.searchsorted(self.distribution[0], data)]
        for oor in np.where(data>np.max(self.distribution[0]))[0]:
            labels[oor] = 1.0
        for oor in np.where(data<np.min(self.distribution[0]))[0]:
            labels[oor] = 1.0
        return np.array(labels, dtype=bool)


    def apply(self, data):
        """
        Use classification map to evaluate whole series.
        This includes transformation.
        """
        if not self.map_ready:
            print("Cannot apply classifier, map is not ready")
            return

        data = ShiftClassifier.transformation_pipeline(data)

        classification_map = self.map[1]
        classification_map = np.append(classification_map, True)
        labels = [classification_map[index] for index in np.searchsorted(self.distribution[0], data)]
        for oor in np.where(data>np.max(self.distribution[0]))[0]:
            labels[oor] = 1.0
        for oor in np.where(data<np.min(self.distribution[0]))[0]:
            labels[oor] = 1.0

        return np.array(labels, dtype=bool)

#######################################################################
# NOTE: do not use this
# TODO: remove
def get_value_index(histogram_bins, measured):
    histogram_bins = np.array(histogram_bins)
    # input array is expected to be sorted

    whr = np.argwhere(histogram_bins>=measured)
    if len(whr) > 0:
        #print(f"FOUND {whr[0]}")
        if whr[0] != 0:
            return int(whr[0]) - 1
        else:
            return int(whr[0])
    else:
        #print(f"FOUND RETURN 0")
        return 1


class DistributionClassifier():
    """
    DEPRECATED: DO NOT USE!
    Computes empirical distribution from data, it is then used
    to create outlier mask for dynamic anomaly detection.

    TODO: static
    """
    def __init__(self, series, bins=10000):
        self.series = np.nan_to_num(series)
        self.histogram = np.histogram(self.series, bins=bins) #, range=(0,100))

    def prepare_classifier(self, probability, dist_type="basic"):
        """
        Set self.classification_mask mask by method.
        TODO: add better estimation algorithm - start with linear approximation between neighbours
        """
        #import timing

        if dist_type == "basic":
            self.result_number, self.probs = classification.compute_probability_level_histogram(self.histogram[0], probability)
            self.classification_mask = self.histogram[0] < self.result_number
        elif dist_type == "improved":
            # pseudo distribution
            self.distribution = np.convolve(self.histogram[0],np.hamming(100), 'same')
            #plt.plot(self.distribution)
            #plt.show()
            self.classification_mask, result_number, probs = classification.compute_probability_level_distribution(self.distribution, probability)
            #plt.plot(self.classification_mask)
            #plt.show()

        elif dist_type == "non-negative":

            self.result_number, self.probs = classification.compute_probability_level_right(self.histogram[0], probability)
            self.level_value = self.histogram[1][self.result_number-1]
            self.classification_mask = [False if i<self.result_number else True for i in range(len(self.histogram[0]))]
        #elif dist_type == "KDE":
        #    import statsmodels.api as sm
        #    kde = sm.nonparametric.KDEUnivariate(self.series)
        #    kde.fit()  # Estimate the densities
        #    plt.plot(kde.support, kde.density, lw=3, label="KDE from samples", zorder=10)
        #    plt.show()
        #    
        #    self.classification_mask, result_number, probs = compute_probability_level_distribution(kde.density)

    def is_anomaly(self, measurement):
        searched_index = get_value_index(self.histogram[1], measurement)
        #plt.plot(self.classification_mask)
        #plt.show()

        #print(f"Index: {searched_index}")
        #print(len(self.classification_mask), searched_index)
        if searched_index >= len(self.classification_mask):
            return True
        return self.classification_mask[searched_index]


class ClassifierSeasonalCenter:
    """
    Seasonal classifier.
    """
    def __init__(self, series: Union[list, np.ndarray], interval):
        self.series = series
        self.interval = interval
        self.initial_computation()

    def classify_sample(self, sample: Union[list, np.ndarray], width=3):

        means = np.array(self.difs_means)
        std_errs = np.array(self.difs_std_errs)
        sample = np.array(sample)

        labels = []
        for i, value in enumerate(sample):
            # TODO: numpy mask + &&
            if value < means[i] - std_errs[i]*width:
                labels.append(True)
            elif value > means[i] + std_errs[i]*width:
                labels.append(True)
            else:
                labels.append(False)

        return labels

    def initial_computation(self):
        self.difs_means, self.difs_std_errs = classification.prepare_center_classifier(self.series, self.interval)

