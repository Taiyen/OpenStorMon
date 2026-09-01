"""
This module contains series transformations helpful as
indicators of specific aspect of time series.
Every output array has the same amount of elements as input.

WIP: Categories:
- basic: diffs, cumulative
- statistical: z-score, percentile scores, stds, MAD
- smoothers/windows
- seasonal variations
- feature based: strengthen feature, feature grouping, "highlight" feature

TODO: all to np, vectorize!
TODO: name review
TODO: there are at least 3 modules with common functionality -> refactor to one

"""
import numpy as np
import math

def differentiate_series(series):# -> np.ndarray:
    series = np.array(series)
    if len(series)>1:
        return np.array(np.concatenate(([series[0]], np.diff(series))))
    else:
        return series


def n_point_difference(series, _diff_interval=1):
    """
    """
    series = np.array(series)
    if len(series)>1:
        diffs =  np.array(np.concatenate(([series[0]], np.diff(series,n=1))))
    else:
        return series
    return [diffs[(i-_diff_interval) * (i-_diff_interval>0) : i].sum() for i in range(1,len(diffs)+1)]


def non_negative_peak_amplifier(series):
    return np.multiply(differentiate_series(series), np.heaviside(differentiate_series(series), 1))


def interval_differenced(series, interval: int=12):# -> np.ndarray:
    series = np.asarray(series)
    if len(series)>interval:
        diffed = [series[i] - series[i - interval] for i in range(interval, len(series))]
        return np.array(np.concatenate((series[:interval], diffed)))
    else:
        return series


def integrate_series(series):# -> np.ndarray:
    return np.array(np.cumsum(np.array(series)))


def to_z_score(series):
    # expect gaussian
    series = np.asarray(series)
    return np.divide(series, np.std(series))


def max_filter(series, window_size=6):
    filtered = [0]
    for i in range(1,window_size):
        filtered.append(np.max(series[:i]))
    for i in range(window_size, len(series)):
        filtered.append(np.max(series[i-window_size:i+1]))
    return filtered


def max_filter_central(series, left=6, right=6):
    filtered = []
    for i in range(1,left):
        filtered.append(np.max(series[:i+right]))
    for i in range(left, len(series)-right):
        filtered.append(np.max(series[i-left:i+right]))
    for i in range(right+1,0,-1):
        filtered.append(np.max(series[-i+left:]))
    return filtered


def delta_point_median(series, rang=9):
    series = np.nan_to_num(series, nan=np.nanmedian(series))
    medians = smooth_median_transform(series, rang)
    return np.abs(np.subtract(series, medians))


def old_shift_delta_groups(series, base_range=72, selection_range=12):
    """
    Feature: distance of two centers: recent and past
    - mean is faster, median more robust

    selection_range = 30 # 20 minute data -> TODO as param from request

    Not exactly the same as older shift_delta_groups, boundary element could differ
    """
    series = np.nan_to_num(series, nan=np.nanmedian(series))
    base_series = smooth_median_transform(series, base_range)
    selected_series = smooth_median_transform(series, selection_range)
    selected_series = np.concatenate((
        selected_series[selection_range:],
        np.ones(selection_range)*selected_series[-1]
    ))
    return np.abs(np.subtract(base_series,selected_series))


def shift_delta_groups(series, base_range=72, selection_range=12, np_method=np.nanmedian):
    """
    Feature: distance of two centers: recent and past
    - mean is faster, median more robust

    """
    series = np.array(series)
    base_series = vect_window_operation(series, np_method, base_range)
    selected_series = vect_window_operation(series, np_method, selection_range)
    selected_series = np.concatenate((
        selected_series[selection_range:],
        np.ones(selection_range)*selected_series[-1]
    ))
    return np.abs(np.subtract(base_series,selected_series))


def smooth_transform(series, window_size=5):
    datab = [[series[(i-window_size)*(i-window_size>0):i]] for i in range(len(series))]
    results = [series[0]]
    for i in range(1,window_size):
        results.append(np.average(series[:i]))
    return np.concatenate((np.array(results), np.ravel(np.average(datab[window_size:], axis=2))))


def smooth_median_transform(series, window_size=5):
    datab = [[series[(i-window_size)*(i-window_size>0):i]] for i in range(len(series))]
    medians = [series[0]]
    for i in range(1,window_size):
        medians.append(np.median(series[:i]))
    return np.concatenate((np.array(medians), np.ravel(np.median(datab[window_size:], axis=2))))


def vect_window_operation(data, np_operation=np.nanmean, window_size=7):
    """
    Vectorized + no memory overhead
    uses np.lib.stride_tricks
    """
    row_count = data.size - window_size + 1
    n = data.strides[0]
    vect_windowing = np.lib.stride_tricks.as_strided(data,shape=(row_count,window_size),strides=(n,n))

    out = np_operation(vect_windowing, axis=1)
    #pad = [operation(data[:i]) for i in range(1,window_size)]
    #pad = np.tile(np.np_operation(data[:window_size]),window_size-1)

    return np.concatenate((
        np.tile(np_operation(data[:window_size]),window_size-1),
        out
    ))


def smooth_percentile_transform(series, window_size=5, percentile=50) -> list:
    smoothed = [0]
    for i in range(1,window_size):
        smoothed.append(np.percentile(series[:i], percentile))
    datab = [[series[(i-window_size)*(i-window_size>0):i]] for i in range(len(series))]
    return np.concatenate((np.array(smoothed), np.ravel(np.percentile(datab[window_size:], percentile, axis=2))))


def compute_delta_jump(series, rang=50):
    """
    Difference to compute_delta_jump_old is mild (edge elements, fix if needed)
    """
    window_medians = smooth_median_transform(series, rang)
    return np.concatenate((
        np.zeros(rang),
        np.abs(np.subtract(
            window_medians[rang:],
            window_medians[:-rang]
        ))
    ))


def std_to_point(series):
    return [np.std(series[:i+1]) for i in range(len(series))]


def std_transform(series, window_size=50):
    return vect_window_operation(series, np.nanstd, window_size)


def old_std_transform(series, window_size=50):
    datab = [[series[(i-window_size)*(i-window_size>0):i]] for i in range(len(series)+1)]
    stds = []
    for i in range(1,window_size):
        stds.append(np.std(series[:i]))
    stds = np.concatenate((np.array(stds), np.ravel(np.std(datab[window_size:], axis=2))))
    return stds


"""
Seasonality-based transformations

"""
def cumulative_seasonal_operation(_data, season_len=12*24, np_operation=np.nanmedian):
    dim_a = math.ceil(len(_data)/season_len)
    dim_b = season_len
    index_shift = dim_a*dim_b - _data.size
    data_pad = np.pad(_data.astype(float), (index_shift, 0), mode='constant', constant_values=np.nan).reshape(dim_a,dim_b)
    return np.ravel([np_operation(data_pad[:i],axis=0) for i in range(1,dim_a+1)])[index_shift:]

def fast_robust_seasonal_centers(_data, season_len=12*24):
    dim_a = math.ceil(len(_data)/season_len)
    dim_b = season_len
    index_shift = dim_a*dim_b - _data.size
    data_pad = np.pad(_data.astype(float), (index_shift, 0), mode='constant', constant_values=np.nan).reshape(dim_a,dim_b)
    return np.ravel([np.nanmedian(data_pad[:i],axis=0) for i in range(1,dim_a+1)])[index_shift:]

def simplified_robust_seasonal_centers(_data, season_len=12*24):
    dim_a = math.ceil(len(_data)/season_len)
    dim_b = season_len
    index_shift = dim_a*dim_b - _data.size
    data_pad = np.pad(_data.astype(float), (index_shift, 0), mode='constant', constant_values=np.nan).reshape(dim_a,dim_b)
    return np.ravel(np.tile(np.nanmedian(data_pad,axis=0),dim_a))[index_shift:]

def get_robust_seasonal_centers(series, season_len=12*24):
    return simplified_robust_seasonal_centers(series, season_len)

def old_robust_seasonal_centers(series, season_len=12*24):
    series = np.asarray(series)
    seasonal_means = []

    for i in range(len(series)):
        if i > season_len:
            seasonal_means.append(np.median(series[:i+1][::-1][::season_len][::-1]))
        else:
            seasonal_means.append(0)
    return seasonal_means

def get_seasonal_std(series, season_len=12*24):
    stds = []

    for i, value in enumerate(series):
        if i > season_len:
            stds.append(np.std(series[:i+1][::-1][::season_len][::-1]))
        else:
            stds.append(0)
    return stds


def get_seasonal_mad(series, season_len=12*24):
    series = np.asarray(series)
    stds = []

    for i, value in enumerate(series):
        if i > season_len:
            stds.append(
                np.median(np.abs(np.subtract(series[:i+1][::-1][::season_len][::-1], np.median(series[:i+1][::-1][::season_len][::-1]))))
            )
        else:
            stds.append(0)
    return stds


def deseason(series, season_len=12*24):
    # experimental season
    series = np.asarray(series)
    series = np.nan_to_num(series)
    processed = []
    for i, value in enumerate(series):
        #print(i, value)
        pcs = series[:i+1][i%season_len::season_len]
        #print(pcs)
        if len(pcs) != 0:
            processed.append(value-np.median(pcs))
        else:
            processed.append(value)
    return processed


def old_deseason_2(series, season_len=12*24):
    series = np.asarray(series)
    # experimental
    series = np.nan_to_num(series)
    processed = []
    for i, value in enumerate(series):
        pcs = series[:i+1][(i+1)%season_len::season_len]

        if len(pcs) != 0:
            if np.std(pcs) != 0:
                mod = np.abs((value-np.median(pcs))/np.std(pcs))
            else:
                mod = 0
            if mod > 10:
                mod = 10
            processed.append(mod)
        else:
            processed.append(0)
    return processed

def deseason_2(series, season_len=12*24):
    return deseason_simple(series, season_len)

def deseason_simple(series, series_len=12*24):
    return np.abs(np.divide(
        np.subtract(
            series,
            fast_robust_seasonal_centers(series, series_len)
        ),
        cumulative_seasonal_operation(series,series_len,np.nanstd)
    ))


def get_seasonal_means(series, season_len=12*24):
    series = np.asarray(series)
    seasonal_means = []

    for i, value in enumerate(series):
        if i > season_len:
            seasonal_means.append(np.mean(series[:i+1][::-1][::season_len][::-1]))
        else:
            seasonal_means.append(0)
    return seasonal_means

#def trend_transform(series, window_size: int=5) -> list:
#    coefs = [0]
#
#    for i in range(1,window_size):
#        coefs.append(0)
#    for i in range(window_size, len(series)-window_size):
#        x = np.arange(0, window_size)
#        y = series[i:i+window_size]
#
#        coef = np.polyfit(x,y,1)
#        coefs.append(coef[0])
#
#    return coefs
