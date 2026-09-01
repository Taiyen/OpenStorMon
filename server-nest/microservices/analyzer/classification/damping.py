"""
TS filters to reduce alerting rate based on conditions.

- this enhances classification strength in situations of rapid changes
  in generative process

"""
import numpy as np
import math

def saturation_criterion(_data, _value, _saturation_limit):
    """
    Filter does not allow more extremes than _saturation_limit
    Reasoning: propagate worst cases
    NOTE: count unfilled -> additional information on previous method failure
    Reasoning: True, if value is in top _saturation_limit amount of extremes
    """
    res_part = np.where(np.array(_data)>=_value)
    if ( np.shape( res_part )[1] <= _saturation_limit):
        return True
    else:
        return False

def window_saturation_criterion(_data, saturation, lookback):
    """
    TODO: rewrite using generators
    - move to transformations

    Principle:
    - take data with computed anomaly score, on given index is true if value is
      in top-"saturation" subset within sliding lookback window

    Possibility to simplify datastructures:
    keep saturation amount of datapoints (index, value)
    on iteration:
        - remove extra indexes
        - update with current value
        - keep inside of last 1/2 of window / enough values to recreate complete window
        - compare to pivots

    """
    return [
        saturation_criterion(
            _data[(i-lookback)*(i-lookback>0):i],
            _value,
            saturation
        ) for i,_value in enumerate(_data)
    ]


def minimal_saturation_criterion(data, saturation, lookback):
    """
    Simplification penalty (classication strength) is small in comparison to window_saturation_criterion.
    However, usage can devaluate as-if runs.
    """
    base_return = np.zeros_like(data, dtype=bool)

    if saturation >= lookback:
        print(f"minimal_saturation_criterion: useless call: saturation={saturation} lookback={lookback}")
        return np.ones_like(data, dtype=bool)

    for i in range(math.ceil(len(data)/lookback)):
        saturation_indexes = np.argsort(data[
            i*lookback:min((i+1)*lookback, len(data))
        ])[-saturation:]

        for k in saturation_indexes:
          base_return[i*lookback+k]=True

    return base_return


def multisaturation_criterion():
    """
    Modulation of label density.
    """

    pass

def local_zscore_damping(_data, _value):
    pass


