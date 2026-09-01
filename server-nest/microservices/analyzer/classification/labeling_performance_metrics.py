"""
This module will be removed.
"""
import classification.performance as perf
import importer.datasets as datasets

def load_xormon_cpu_data():
    return datasets.load_xormon_cpu_data()

def preload_data():
    return datasets.preload_data()

def load_preloaded_data():
    return datasets.load_preloaded_data()

def load_data():
    return datasets.load_data()

def evaluate_classifier_performance(classification_function, # labeling classification.function name
                                    plot=False,
                                    compound=False,
                                    compound_interval=12,
                                    input_df=datasets.load_preloaded_data(),
                                    benchmark_type='default'):

    return perf.evaluate_classifier(
        classification_function=classification_function,
        debug_plot=plot,
        parallel_run=True,
        compound=compound,
        compound_interval=compound_interval,
        input_df=input_df,
        benchmark_type=benchmark_type
    )

