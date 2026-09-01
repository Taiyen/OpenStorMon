import io
import matplotlib.pyplot as plt
import configparser
import base64
import classification.classification as classification

Config = configparser.ConfigParser(
  converters={
    'tuple_int': lambda input: tuple(int(k.strip()) for k in input[1:-1].split(','))
  }
)
Config.read('analyzer.ini')

FIG_SIZE = Config.gettuple_int('GenerateSample', 'FigSize')
DEVELOP_CHECK_GENERATE = Config.getboolean('Debug', 'DevCheckGenerate')
FIG_SIZE_MINIMIZED = Config.gettuple_int('GenerateSample', 'FigSizeMinimized')


def plot_labels(cumulative_labels):
  plt.figure(figsize=FIG_SIZE_MINIMIZED)
  #plt.title(f"TOTAL: {np.sum(cumulative_labels)}")
  plt.plot(cumulative_labels)
  pic_data = io.BytesIO()
  plt.tight_layout()
  plt.savefig(pic_data, format='png')
  plt.clf()
  pic_data.seek(0)
  plt.close()
  return base64.b64encode(pic_data.read()).decode()

def generate_encoded_descriptive_pictures(
    processed_df,
    request,
    classifier_representation):

    encoded_pictures = []
    if DEVELOP_CHECK_GENERATE:
        try:
            plt.figure(figsize=FIG_SIZE)
            plt.title(request.pic_label())
            plt.plot(classifier_representation.distribution[0], classifier_representation.distribution[1])
            pic_data = io.BytesIO()
            plt.savefig(pic_data, format='png')
            plt.clf()
            pic_data.seek(0)
            plt.close()
            encoded_picture = base64.b64encode(pic_data.read()).decode()
            encoded_pictures.append(encoded_picture)
        except:
            pass
        try:
            plt.figure(figsize=FIG_SIZE)
            plt.title(request.pic_label())
            plt.plot(classifier_representation.histogram[0])
            pic_data = io.BytesIO()
            plt.savefig(pic_data, format='png')
            plt.clf()
            pic_data.seek(0)
            plt.close()
            encoded_picture = base64.b64encode(pic_data.read()).decode()
            encoded_pictures.append(encoded_picture)
        except:
            pass
        try:
            plt.figure(figsize=FIG_SIZE)
            plt.title(request.pic_label())
            plt.plot(classifier_representation.transformed_data)
            pic_data = io.BytesIO()
            plt.savefig(pic_data, format='png')
            plt.clf()
            pic_data.seek(0)
            plt.close()
            encoded_picture = base64.b64encode(pic_data.read()).decode()
            encoded_pictures.append(encoded_picture)
        except:
            pass

    plt.figure(figsize=FIG_SIZE)
    plt.title(request.pic_label())
    plt.grid(linestyle=":", color="grey")
    processed_df = processed_df.tail(4000)
    classification.plot_coordinate_labels(processed_df.index, processed_df["labels"].values)
    plt.plot(processed_df.index, processed_df["Value"].values)
    plt.tight_layout()
    pic_data = io.BytesIO()
    plt.savefig(pic_data, format='png')
    plt.clf()
    pic_data.seek(0)
    plt.close()
    encoded_picture = base64.b64encode(pic_data.read()).decode()
    encoded_pictures.append(encoded_picture)

    return encoded_pictures
