import numpy as np


def compound_label_check(labels, window_len=12):
    """
    Split series to windows of len window_len (first window could be smaller)
    Then mark appropriate coordinate as true if split includes true label.

    Example:
    IN:     [True, True, False, False, True, False], 2
    OUT:    {1:True, 5: True}
    """
    marks = {}

    split_points = np.arange(window_len,len(labels), window_len)

    splits = np.split(labels[::-1], split_points)[::-1]
    if (sum(splits[0])) > 0:
        marks[len(splits[0])-1] = True

    for i, split in enumerate(splits[1:]):
        #print(i, split)
        if (sum(split)) > 0:
            marks[len(splits[0])-1+(i+1)*window_len] = True

    return marks

def apply_compound(labels_in, interval):
    """
    For "as-if" run
    """
    modified_labels = labels_in.copy()
    repeat_index = -2*interval

    for i,value in enumerate(modified_labels):
        if value:
            if abs( repeat_index - i ) < interval:
                modified_labels[i] = False
            else:
                repeat_index = i

    return modified_labels

def compound_labels(labels, compound_window_size=12):
    """
    input series is splitted by compound_window_size
    - split -> true if it includes true
    return array is mapping splits
    NOTE: return of start indexes could be useful
    """
    split_points = np.arange(compound_window_size,len(labels), compound_window_size)

    splits = np.split(labels[::-1], split_points)[::-1]

    compunded_labels = []
    for split in splits:
        if (sum(split)) > 0:
            compunded_labels.append(True)
        else:
            compunded_labels.append(False)

    return compunded_labels

