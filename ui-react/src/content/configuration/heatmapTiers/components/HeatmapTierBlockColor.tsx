import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { Interval, Tier } from "@dto/heatmap.dto";
import { Button, Form, FormInstance, FormListFieldData, Input, InputNumber, Space, Tooltip, Typography } from "antd";
import { FC, ReactNode } from "react";
import { COLORS } from "../interfaces/constants";
import HeatmapTierColorPicker from "./HeatmapTierColorPicker";

const { Text } = Typography;

const MAX_INTERVALS = 24

type ValueInterval = "read_intervals" | "write_intervals"
interface Props {
  fields: FormListFieldData[]
  add: (defaultValue?: Interval, insertIndex?: number) => void
  remove: (index: number | number[]) => void
  errors: ReactNode[]
  form: FormInstance<Tier>
  labelInterval: string
  valueInterval: ValueInterval
  isModalVisible: boolean
}

const validateNumber = (number: number): boolean => {
  const reg = /^(\d)*(\.)?([0-9]{1})?$/
  return !reg.test(number.toString())
}
const validateDuplicate = (
  number: number,
  form: FormInstance<Tier>,
  valueInterval: ValueInterval
): boolean => {
  const tmpForm = form.getFieldsValue()
  const tmpValueInterval = tmpForm[valueInterval]

  const filteredArr = tmpValueInterval?.filter((obj) => obj.limit === number)
  if (filteredArr.length > 1) {
    return true
  }
  return false
}

const HeatmapTierBlockColor: FC<Props> = (props) => {
  const {
    fields,
    add,
    remove,
    errors,
    form,
    labelInterval,
    valueInterval,
    isModalVisible,
  } = props

  const valueInput: Interval[] = Form.useWatch(valueInterval)

  const handleAddInterval = () => {
    const lastLimit = valueInput?.[fields.length - 1]?.limit
    add({
      color:
        fields?.length < 24 ? COLORS[fields.length] : COLORS[Math.floor(Math.random() * 25) + 1],
      limit: typeof lastLimit === 'number' ? lastLimit + 1 : 1,
    })
  }

  const handleInputInterval = () => {
    void form.validateFields()
  }

  return (
    <>
      <Text strong className='xm-heatmap-section-title'>
        {labelInterval} intervals
      </Text>
      {fields.map(({ key, name, ...restField }) => {
        return (
          <Space key={key} className='xm-heatmap-interval-row' align='center'>
            <Form.Item
              label={`${name + 1}`.padStart(2, "0")}
              {...restField}
              name={[name, "color"]}
              rules={[
                {
                  required: true,
                  message: "Missing color",
                },
              ]}
            >
              <Input
                className='xm-heatmap-hex'
                placeholder='HEX color'
                minLength={4}
                maxLength={7}
              />
            </Form.Item>
            <Form.Item>
              <Space.Compact>
                <span className="xm-heatmap-color-addon">
                  <HeatmapTierColorPicker
                    form={form}
                    id={name}
                    position={valueInterval}
                    isModalVisible={isModalVisible}
                  />
                </span>
                <Form.Item
                  {...restField}
                  noStyle
                  name={[name, "limit"]}
                  rules={[
                    {
                      validator: async (_, names: number) => {
                        if (names && validateNumber(names)) {
                          return Promise.reject(new Error("Only 1 digit after comma"))
                        }
                        if (names && validateDuplicate(names, form, valueInterval)) {
                          return Promise.reject(new Error("Limit must be unique"))
                        }
                      },
                    },
                    {
                      required: true,
                      message: "Limit is required",
                    },
                  ]}
                >
                  <InputNumber
                    onChange={handleInputInterval}
                    min={0.1}
                    step={0.1}
                    placeholder='Limit'
                  />
                </Form.Item>
              </Space.Compact>
            </Form.Item>
            <div className='xm-heatmap-remove-wrap'>
              <Tooltip
                title={fields.length < 2 ? "At least 1 interval is required" : "Remove interval"}
              >
                <Button
                  className='xm-heatmap-remove-button'
                  type='link'
                  icon={<MinusCircleOutlined />}
                  onClick={() => remove(name)}
                  disabled={fields.length < 2}
                ></Button>
              </Tooltip>
            </div>
          </Space>
        )
      })}
      <Form.Item className='xm-heatmap-add-item'>
        <Tooltip title={fields.length >= MAX_INTERVALS ? `Maximum ${MAX_INTERVALS} intervals` : undefined}>
          <Button
            type='dashed'
            onClick={() => handleAddInterval()}
            block
            icon={<PlusOutlined />}
            disabled={fields.length >= MAX_INTERVALS}
          >
            {labelInterval} Interval
          </Button>
        </Tooltip>
      </Form.Item>

      <Form.ErrorList errors={errors} />
    </>
  )
}

export default HeatmapTierBlockColor
