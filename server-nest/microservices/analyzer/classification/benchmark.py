"""
TODO: add unittest to prevent regression (minimal parameter criteria)
TODO: proper parameter matrix test for specific models

"""

import classification.classification as classification
import classification.performance as perf
import importer.datasets as datasets

PLOTTING = False
DEBUG_PLOT = False
PARALLELIZE = True

def evaluate_model_performance(
    parallelization=PARALLELIZE,
    sample_size=100):
    """
    - hand-check
    - model comparison on scale
    - search weak spots
    - prevent performance regression

    """
    df = datasets.load_preloaded_data()
    print(df.head())

    results = perf.ClassifierPerfResultsHandler()
    compound_interval = 4

    #evaluation = perf.evaluate_classifier(
    #    classification_function=classification.classification_pipeline,
    #    parallel_run=parallelization,
    #    debug_plot=DEBUG_PLOT,
    #    compound=True,
    #    compound_interval=compound_interval,
    #    input_df=df
    #)
    #results.add(perf.ClassifierPerfResult("Combined: peak+step", evaluation))
    #evaluation = perf.evaluate_classifier(
    #    classification_function=classification.tsb_classification,
    #    parallel_run=parallelization,
    #    debug_plot=DEBUG_PLOT,
    #    compound=True,
    #    compound_interval=compound_interval,
    #    input_df=df
    #)
    #results.add(perf.ClassifierPerfResult("tsb_classification", evaluation))

    evaluation = perf.evaluate_classifier(
        classification_function=classification.seasonal_peak_classification_pipeline,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("Seasonal peaks med", evaluation))

    evaluation = perf.evaluate_classifier(
        classification_function=classification.shift_restricted_damping_filter,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("shift_restricted_damping_filter", evaluation))


    evaluation = perf.evaluate_classifier(
        classification_function=classification.seasonal_peak_classification_pipeline_2,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("Seasonal peaks MAD", evaluation))

    evaluation = perf.evaluate_classifier(
        classification_function=classification.classify_peak_old,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("Peaks total std", evaluation))

    evaluation = perf.evaluate_classifier(
        classification_function=classification.peak_step,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("STD: SP+peak", evaluation))

    evaluation = perf.evaluate_classifier(
        classification_function=classification.shift_restricted,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("SHIFT RESTRICTED: filtered", evaluation))

    evaluation = perf.evaluate_classifier(
        classification_function=classification.shift_restricted_nofilter,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("SHIFT RESTRICTED: no filter", evaluation))

    evaluation = perf.evaluate_classifier(
        classification_function=classification.shift_restricted_damping,
        parallel_run=parallelization,
        debug_plot=DEBUG_PLOT,
        compound=True,
        compound_interval=compound_interval,
        input_df=df,
        sample_size=sample_size
    )
    results.add(perf.ClassifierPerfResult("SHIFT RESTRICTED: Damping", evaluation))

    if PLOTTING:
        results.plot()
        results.describe()

    return results


