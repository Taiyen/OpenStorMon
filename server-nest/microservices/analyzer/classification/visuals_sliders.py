import classification.classifiers as classifiers
import plotly.graph_objects as go
import numpy as np


def show_sensitivity_slider_shift(data):
    shifter = classifiers.ShiftClassifier()
    shifter.estimate_distribution(data)

    all_labels = []
    for i in range(1,100):
        shifter.compute_classification_map(i*2)
        labels = shifter.apply(data)
        #print(shifter.directly_apply([10,0]))
        if not len(all_labels) == 0:
            all_labels.append(labels)
        else:
            all_labels = [labels]

    show_label_slider(data, all_labels)


def show_label_slider(data, all_labels):
    fig = go.Figure()
    fig.update_layout(yaxis_range=[np.min(data),np.max(data)])

    fig.add_trace(
        go.Scatter(
            visible=False,
            line=dict(color="#0000D1", width=1),
            name="Data",
            y=data
        ),
    )

    for i,labels in enumerate(all_labels):
        total = np.sum(labels)
        for j,element in enumerate(labels):
            if element:
                try:
                    labels[j-1] = True
                except:
                    pass
        fig.add_trace(
            go.Scatter(
                visible=False,
                line=dict(color="#00CED1", width=3),
                name=f"s = {i} [{total}]",
                y=np.where(labels, data, None)
            ),
        )

    fig.data[50].visible = True
    fig.data[0].visible = True

    steps = []
    for i in range(len(fig.data)):
        step = dict(
            method="update",
            args=[{"visible": [False] * len(fig.data)},
                  {"title": "Sensitivity: " + str(i)}],
        )
        step["args"][0]["visible"][i] = True
        step["args"][0]["visible"][0] = True
        steps.append(step)

    sliders = [dict(
        active=5,
        currentvalue={"prefix": "Sensitivity: "},
        pad={"t": 50},
        steps=steps
    )]

    fig.update_layout(
        sliders=sliders
    )

    fig.show()
    