"""
Module for data modification, load and anomaly simulation.
- generate labeled anomalous loads
- modify input data to create testable anomalies
- minimal benchmarks: create clearly anomalous examples, that must always be detected

Load-like series generation:
----------------------------
TODO: variance change
TODO: variance test: add noise transformation
TODO: generator based on more complex distributions

Random sample: method to create uniquely anomalous series each time
=> randomized selection of modifications
- generate random stationary load
- modify load with anomalies
-> use to check detection quality

Extensions to consider:
- data for prediction robustness tests
- random arima generator
- local trend change

"""
import random
import numpy as np


def step_impulse(series, coor, amplitude):
    t = np.arange(0, len(series), step=1)
    step_impulse = np.heaviside(t-coor,1)*amplitude
    return step_impulse


def point_impulse(series, coor, amplitude):
    import scipy
    point_impulse = scipy.signal.unit_impulse(len(series), coor)*amplitude
    return point_impulse


def add_step(_series, _labels, _fraction, _amplitude):
    adder = step_impulse(_series, coor=int(len(_series)*_fraction), amplitude=_amplitude)
    _labels[int(len(_series)*_fraction)] = True
    _series = np.subtract(_series, adder)
    return _series, _labels


def add_step_anomalies(series, _anomaly_count=3):
    series = np.array(series)
    labels = np.zeros_like(series, dtype=bool)

    series = np.nan_to_num(series)
    _base_avg = np.average(series)

    for i in range(_anomaly_count):
        _base_fraction = random.randrange(400,1000,1) / 1000
        _base_amplitude = (-1)**random.randrange(0,2) * random.randrange(400,2000,1) / 1000 * _base_avg
        series, labels = add_step(series, labels, _base_fraction, _base_amplitude)

    series = np.array(series)

    if np.min(series) < 0:
        # allow more modifications without the need to take series type into account
        series = np.add(series, -np.min(series))

    return series, labels


def add_anomalies(series):
    series = np.array(series)
    labels = np.zeros_like(series, dtype=bool)

    fraction = 3/7
    point_imp = point_impulse(series, coor=int(len(series)*fraction), amplitude=(1+2*np.average(series)))
    labels[int(len(series)*fraction)] = True
    series = np.add(series, point_imp)

    fraction=5/7
    point_imp = point_impulse(series, coor=int(len(series)*fraction), amplitude=(1+2*np.average(series)))
    labels[int(len(series)*fraction)] = True
    series = np.add(series, point_imp)

    fraction=6/7
    point_imp = point_impulse(series, coor=int(len(series)*fraction), amplitude=(1+2*np.average(series)))
    labels[int(len(series)*fraction)] = True
    series = np.add(series, point_imp)


    fraction = 3/5
    adder = step_impulse(series, coor=int(len(series)*fraction), amplitude=(1+2*np.average(series)))
    labels[int(len(series)*fraction)] = True
    series = np.add(series, adder)

    fraction = 3.5/5
    adder = step_impulse(series, coor=int(len(series)*fraction), amplitude=(1+2*np.average(series)))
    labels[int(len(series)*fraction)] = True
    series = np.subtract(series, adder)

    fraction = 4/5
    adder = step_impulse(series, coor=int(len(series)*fraction), amplitude=(1+2*np.average(series)))
    labels[int(len(series)*fraction)] = True
    series = np.add(series, adder)

    series = np.array(series)

    if np.min(series) < 0:
        # allow more modifications without the need to take series type into account
        series = np.add(series, -np.min(series))

    return series, labels


def add_seasonal_peaks(series, interval=12*24, start=0, amplitude=20, random=False):
    series = np.array(series)
    labels = np.zeros_like(series, dtype=bool)

    for i in range(len(series)):
        amplitude_use = amplitude
        if random:
            amplitude_use = (1+np.random.random()) * amplitude

        if i % interval == start:
            point_imp = point_impulse(series,coor=i,amplitude=amplitude_use)
            series = np.add(series, point_imp)

    return series, labels


def generate_series(series_size, type="diff"):
    series = []
    random_walk_distribution = [-1.1,-1,0,1,1.1]

    a, b, size = 2.0, 5.0, 5000
    rng = np.random.default_rng()
    random_distribution_b = rng.beta(a=a, b=b, size=size)
    #for i in range(series_size):
    #  value = random_distribution[np.random.randint(0,len(random_distribution))]
    #  series.append(value)
    #
    #series = integrate_series(series)

    for i in range(series_size):
        value = random_walk_distribution[np.random.randint(0,len(random_walk_distribution))]
        series.append(value)
    series = np.array(series)

    return series


def gaussian_noise(series_size, loc=0, scale=1):
    return np.random.normal(loc=loc, scale=scale, size=(1, series_size))[0]


def gaussian_randomwalk_series(series_size, loc=0, scale=1):
    return np.cumsum(np.random.normal(loc=loc, scale=scale, size=(1, series_size)))


def sudden_process_swap():
    """
    Usage: simplest test of minimalization of detection triggers after swap
    """
    data_a = gaussian_noise(1000,0,3)
    data_b = gaussian_noise(1000,10,7)
    data = np.concatenate((data_a, data_a, data_a, data_b, data_a))
    return data


def variance_change(_size):
    data_a = gaussian_noise(int(_size/2),0,3)
    data_b = gaussian_noise(_size,0,10)

    data = np.concatenate((data_a, data_b))[:_size]

    return data


def base_pattern(_interval):
    return np.concatenate((
        np.linspace(0,int(_interval/2)+1,int(_interval/2)+1),
        np.linspace(int(_interval/2), 0, int(_interval/2))
    ))


def randomized_repeated_pattern(_size=5000, _base_interval=1200, _generator="abs_gauss"):
    pattern = base_pattern(int(_size/8))

    pattern = np.concatenate((pattern, pattern))
    pattern = np.concatenate((pattern, pattern))
    pattern = np.concatenate((pattern, pattern))
    pattern = np.concatenate((pattern, pattern))

    if _generator=="abs_gauss":
        pattern = np.add(pattern, np.abs(gaussian_noise(len(pattern), 0, 100)))
    else:
        print("No _generator specified")

    return pattern[:_size]

