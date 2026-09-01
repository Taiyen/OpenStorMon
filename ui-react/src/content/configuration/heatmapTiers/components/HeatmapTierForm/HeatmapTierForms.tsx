import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Interval, Tier } from '@dto/heatmap.dto';
import {
  Button,
  Divider,
  Form,
  FormListFieldData,
  Input,
  InputNumber,
  Space,
  Spin,
  Typography
} from 'antd';
import { AxiosError } from 'axios';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { GLOB } from 'src/util/Glob';
import { Log } from '../../../../../service/log.service';
import { createTierAPI, putEditTierAPI } from '../../API/HeatmapTiersAPI';
import { randomColor } from '../../helpers/functions';
import { TITLES } from '../../interfaces/constants';
import HeatmapTierBlockColor from '../HeatmapTierBlockColor';
import './HeatmapTierForms.less';

const { Text } = Typography;

interface Props {
  titleModal: TITLES;
  isModalVisible: boolean;
  dataEditTier: Tier;
  upDateTiers: () => void;
  clickCancelModal: () => void;
  currentId: string;
  isLoadingTier: boolean;
  setIsLoading: Dispatch<SetStateAction<boolean>>;
  tierLabels: string[];
}

const layoutInputs = {
  labelCol: {
    span: 6,
  },
  wrapperCol: {
    span: 16,
  },
};

const tailLayout = {
  wrapperCol: {
    offset: 6,
  },
};

const HeatmapTierForms: FC<Props> = (props) => {
  const {
    titleModal,
    isModalVisible,
    clickCancelModal,
    dataEditTier,
    upDateTiers,
    currentId,
    isLoadingTier,
    setIsLoading,
  } = props;

  const [form] = Form.useForm<Tier>();

  const initialValues =
    titleModal === TITLES.EDIT
      ? dataEditTier
      : {
          read_intervals: [{ color: randomColor(0), limit: undefined }],
          write_intervals: [{ color: randomColor(0), limit: undefined }],
        };

  const sortDataIntervals = (values: Tier): Tier => {
    const newData: Tier = JSON.parse(JSON.stringify(values));
    const readIntervals: Interval[] = JSON.parse(JSON.stringify(values.read_intervals));
    const writeIntervals: Interval[] = JSON.parse(JSON.stringify(values.write_intervals));
    readIntervals.sort((a, b) => a.limit - b.limit);
    writeIntervals.sort((a, b) => a.limit - b.limit);
    const dataTier: Tier = {
      ...newData,
      read_intervals: readIntervals,
      write_intervals: writeIntervals,
    };
    return dataTier;
  };

  const onFinish = (values: Tier) => {
    setIsLoading(true);
    const newData = sortDataIntervals(values);
    if (titleModal === TITLES.NEW) {
      createTierAPI(newData)
        .then(() => {
          upDateTiers();
          Log.success('Successfully Created');
        })
        .catch((error) => {
          const axiosError = error as AxiosError<BasicResponseDTO>;
          console.error(axiosError);
        });
    }
    if (titleModal === TITLES.EDIT) {
      putEditTierAPI(currentId, newData)
        .then(() => {
          upDateTiers();
          Log.success('Successfully Updated');
        })
        .catch((error) => {
          const axiosError = error as AxiosError<BasicResponseDTO>;
          console.error(axiosError);
        });
    }
    handleCancel();
  };

  const handleCancel = () => {
    clickCancelModal();
  };

  const validateIntegerNumber = (number: number): boolean => {
    const reg = /^\d+$/;
    return !reg.test(number.toString());
  };

  const validateEmptySpaces = (string: string): boolean => {
    const reg = /^\S(?:\s*\S)*$/;
    return !reg.test(string);
  };

  return (
    <XmModal
      title={!isLoadingTier && dataEditTier ? `${titleModal} ${dataEditTier?.label}` : titleModal}
      footer={null}
      onOk={() => form.submit()}
      onCancel={handleCancel}
      open={isModalVisible}
      width={565}
      destroyOnHidden
    >
      {isLoadingTier ? (
        <div className='xm-heatmap-loading'>
          <Spin />
        </div>
      ) : (
        <Form
          onFinish={onFinish}
          name='tier'
          form={form}
          layout='horizontal'
          autoComplete='off'
          initialValues={initialValues}
          clearOnDestroy
        >
          <Form.Item
            {...layoutInputs}
            label='Name'
            name='label'
            rules={[
              {
                validator: async (_, names: string) => {
                  if (names && validateEmptySpaces(names)) {
                    return Promise.reject(new Error('No leading or trailing spaces'));
                  }
                  if (
                    names &&
                    props.tierLabels
                      .filter((label) => (titleModal === TITLES.EDIT ? label !== dataEditTier?.label : label))
                      .includes(names)
                  ) {
                    return Promise.reject(new Error('Tier name must be unique'));
                  }
                  return Promise.resolve();
                },
              },
              GLOB.TitleCharactersValidatorRule,
              { required: true, message: 'Tier name is required' },
            ]}
          >
            <Input
              placeholder='Enter a tier name'
              allowClear
              className='xm-heatmap-input'
              maxLength={70}
            />
          </Form.Item>
          <Form.Item
            {...layoutInputs}
            label='Pool IO min'
            name='limit_pool'
            rules={[
              {
                validator: async (_, names: number) => {
                  if (names && validateIntegerNumber(names)) {
                    return Promise.reject(new Error('Only Integers'));
                  }
                },
              },
              { required: true, message: 'Please enter a minimum Pool IOPS value' },
            ]}
          >
            <InputNumber
              min={1}
              step={1}
              className='xm-heatmap-input'
              placeholder='Enter minimum Pool IOPS'
            />
          </Form.Item>
          <Form.Item
            {...layoutInputs}
            label='Volume IO min'
            name='limit_volume'
            rules={[
              {
                validator: async (_, names: number) => {
                  if (names && validateIntegerNumber(names)) {
                    return Promise.reject(new Error('Only Integers'));
                  }
                },
              },
              { required: true, message: 'Please enter a minimum Volume IOPS value' },
            ]}
          >
            <InputNumber
              min={1}
              step={1}
              className='xm-heatmap-input'
              placeholder='Enter minimum Volume IOPS'
            />
          </Form.Item>
          <Divider className='xm-heatmap-divider' />
          <Text type='secondary' className='xm-heatmap-hint'>
            Interval values must be unique within Read and Write sections.
          </Text>
          <div className='xm-heatmap-block-color'>
            <div>
              <Form.List
                name='read_intervals'
                rules={[
                  {
                    validator: async (_, name: Interval[]) => {
                      if (!name || name.length < 1) {
                        return Promise.reject(new Error('Please add at least 1 interval'));
                      }
                    },
                  },
                ]}
              >
                {(fields: FormListFieldData[], { add, remove }, { errors }) => (
                  <HeatmapTierBlockColor
                    fields={fields}
                    isModalVisible={isModalVisible}
                    add={add}
                    remove={remove}
                    errors={errors}
                    form={form}
                    labelInterval={'Read'}
                    valueInterval={'read_intervals'}
                  />
                )}
              </Form.List>
            </div>
            <div>
              <Form.List
                name='write_intervals'
                rules={[
                  {
                    validator: async (_, name: Interval[]) => {
                      if (!name || name.length < 1) {
                        return Promise.reject(new Error('Please add at least 1 interval'));
                      }
                    },
                  },
                ]}
              >
                {(fields: FormListFieldData[], { add, remove }, { errors }) => (
                  <HeatmapTierBlockColor
                    fields={fields}
                    isModalVisible={isModalVisible}
                    add={add}
                    remove={remove}
                    errors={errors}
                    form={form}
                    labelInterval={'Write'}
                    valueInterval={'write_intervals'}
                  />
                )}
              </Form.List>
            </div>
          </div>
          <Form.Item {...tailLayout} className='xm-heatmap-footer'>
            <Space>
              <Button htmlType='button' onClick={handleCancel}>
                Cancel
              </Button>
              <Button type='primary' htmlType='submit'>
                {titleModal === TITLES.EDIT ? 'Save' : 'Create'}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      )}
    </XmModal>
  );
};

export default HeatmapTierForms;
