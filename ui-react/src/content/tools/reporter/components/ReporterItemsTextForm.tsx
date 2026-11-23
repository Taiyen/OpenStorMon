import { BoldOutlined, ItalicOutlined, UnderlineOutlined } from "@ant-design/icons";
import { Button, Form, FormInstance, Input, Radio, RadioChangeEvent } from "antd";
import { Dispatch, FC, SetStateAction } from "react";
import { XmInputNumberUnit } from "src/component/compactAddon/XmInputNumberUnit";
import { optionsArray } from "../helpers/functions";
import { FONT_STYLES_ITEMS_LABEL, NAMEPATH_ITEMS_FORM } from "../interface/constants";
import { IStyleValue, IUpdateReportItem, StyleValue } from "../interface/iReporterItemsModal";
import ReporterColorPicker from "./ReporterColorPicker";

interface Props {
  formItems: FormInstance<IUpdateReportItem>;
  dataItem: IUpdateReportItem;
  styleValue: IStyleValue;
  setStyleValue: Dispatch<SetStateAction<IStyleValue>>;
  decorationValue: string;
}


const ReporterItemsTextForm: FC<Props> = ({ dataItem, formItems, styleValue: { fontStyle, isBold, isCustomStyles, isItalic, isSimpleStyles, isUnderline }, setStyleValue, decorationValue }) => {
  const onStyle = (event: RadioChangeEvent) => {
    const { value } = event.target as { value: StyleValue; };
    if (value === "simple" || value === "custom") {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.style, dataItem?.data?.style);
    }
    setStyleValue(prevStat => ({ ...prevStat, fontStyle: value }));
  };
  const handleBold = () => {
    setStyleValue(prevStat => {
      const { isBold } = prevStat;
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.styleBold, !isBold);
      return { ...prevStat, isBold: !isBold };
    });
  };
  const handleItalic = () => {
    setStyleValue(prevStat => {
      const { isItalic } = prevStat;
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.styleItalics, !isItalic);
      return { ...prevStat, isItalic: !isItalic };
    });
  };
  const handleUnderline = () => {
    setStyleValue(prevStat => {
      const { isUnderline } = prevStat;
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.styleUnderline, !isUnderline);
      return { ...prevStat, isUnderline: !isUnderline };
    });
  };
  return (
    <>
      <Form.Item
        label='Text'
        name={NAMEPATH_ITEMS_FORM.text}
        rules={[{ required: true, message: "Please enter Text!" }]}
      >
        <Input.TextArea
          autoSize={{ minRows: 1, maxRows: 9 }}
          placeholder='Enter Text'
          rows={dataItem?.data?.text?.split("\n").length}
        />
      </Form.Item>
      <Form.Item label='Add Font Styles'>
        <Radio.Group
          value={fontStyle}
          optionType='button'
          buttonStyle='solid'
          onChange={onStyle}
          options={optionsArray(FONT_STYLES_ITEMS_LABEL)}
        />
      </Form.Item >
      {(['h1', 'h2', 'h3', 'h4'].includes(fontStyle)) && (
        <Form.Item style={{ display: "none" }} name={NAMEPATH_ITEMS_FORM.style}></Form.Item>
      )
      }
      {
        isCustomStyles && (
          <>
            <Form.Item
              label='Font Size'
              name={NAMEPATH_ITEMS_FORM.fontSize}
              wrapperCol={{ span: 7 }}
            >
              <XmInputNumberUnit placeholder='16' min={1} max={100} unit='px' />
            </Form.Item>
            <Form.Item
              label='Line Height'
              name={NAMEPATH_ITEMS_FORM.lineHeight}
              wrapperCol={{ span: 7 }}
            >
              <XmInputNumberUnit placeholder='1.5' step='0.1' min={1} max={100} unit='em' />
            </Form.Item>
            <Form.Item
              label='Letter Spacing'
              name={NAMEPATH_ITEMS_FORM.characterSpacing}
              wrapperCol={{ span: 7 }}
            >
              <XmInputNumberUnit placeholder='0' min={-10} max={100} unit='pt' />
            </Form.Item>
            <Form.Item
              label='Margin Top'
              name={NAMEPATH_ITEMS_FORM.marginTop}
              wrapperCol={{ span: 7 }}
            >
              <XmInputNumberUnit placeholder='0' min={0} max={100} unit='px' />
            </Form.Item>
            <Form.Item
              label='Margin Right'
              name={NAMEPATH_ITEMS_FORM.marginRight}
              wrapperCol={{ span: 7 }}
            >
              <XmInputNumberUnit placeholder='0' min={0} max={100} unit='px' />
            </Form.Item>
            <Form.Item
              label='Margin Bottom'
              name={NAMEPATH_ITEMS_FORM.marginBottom}
              wrapperCol={{ span: 7 }}
            >
              <XmInputNumberUnit placeholder='0' min={0} max={100} unit='px' />
            </Form.Item>
            <Form.Item
              label='Margin Left'
              name={NAMEPATH_ITEMS_FORM.marginLeft}
              wrapperCol={{ span: 7 }}
            >
              <XmInputNumberUnit placeholder='0' min={0} max={100} unit='px' />
            </Form.Item>
          </>
        )
      }
      {
        (isSimpleStyles || isCustomStyles) && (
          <Form.Item label='Text style'>
            <Form.Item noStyle name={NAMEPATH_ITEMS_FORM.styleBold}>
              <Button
                type={isBold ? "primary" : "default"}
                onClick={handleBold}
                icon={<BoldOutlined />}
              />
            </Form.Item>
            <Form.Item noStyle name={NAMEPATH_ITEMS_FORM.styleItalics}>
              <Button
                type={isItalic ? "primary" : "default"}
                onClick={handleItalic}
                icon={<ItalicOutlined />}
              />
            </Form.Item>
            <Form.Item noStyle name={NAMEPATH_ITEMS_FORM.styleUnderline}>
              <Button
                type={isUnderline ? "primary" : "default"}
                onClick={handleUnderline}
                icon={<UnderlineOutlined />}
              />
            </Form.Item>
            <Form.Item name={NAMEPATH_ITEMS_FORM.color} noStyle>
              <ReporterColorPicker form={formItems} pathKey={"color"} />
            </Form.Item>
          </Form.Item>
        )
      }
      {
        isCustomStyles && (
          <>
            <Form.Item
              label='Background Color'
              name={NAMEPATH_ITEMS_FORM.background}
              rules={[
                {
                  message: "Please input Background Color in HEX format!",
                  pattern: /^#(?:[0-9a-fA-F]{3}){1,2}$/,
                },
              ]}
              wrapperCol={{ span: 9 }}
            >
              <ReporterColorPicker form={formItems} pathKey={"background"} />
            </Form.Item>
            <Form.Item label='Text Align' name={NAMEPATH_ITEMS_FORM.alignment}>
              <Radio.Group buttonStyle='solid'>
                <Radio.Button value='left'>Left</Radio.Button>
                <Radio.Button value='center'>Center</Radio.Button>
                <Radio.Button value='right'>Right</Radio.Button>
                <Radio.Button value='justify'>Justify</Radio.Button>
              </Radio.Group>
            </Form.Item>

            <Form.Item label='Text Decoration' name={NAMEPATH_ITEMS_FORM.decoration}>
              <Radio.Group buttonStyle='solid'>
                <Radio.Button value='none'>None</Radio.Button>
                <Radio.Button value='underline'>
                  <u>Underline</u>
                </Radio.Button>
                <Radio.Button value='lineThrough'>
                  <s>Line Through</s>
                </Radio.Button>
                <Radio.Button value='overline' style={{ textDecoration: "overline" }}>
                  Overline
                </Radio.Button>
              </Radio.Group>
            </Form.Item>
            {!(decorationValue === "none" || decorationValue === undefined) && (
              <>
                <Form.Item
                  label='Text Decoration Style'
                  name={NAMEPATH_ITEMS_FORM.decorationStyle}
                >
                  <Radio.Group buttonStyle='solid'>
                    <Radio.Button value='none'>None</Radio.Button>
                    <Radio.Button value='dashed' style={{ textDecorationStyle: "dashed" }}>
                      Dashed
                    </Radio.Button>
                    <Radio.Button value='dotted' style={{ textDecorationStyle: "dotted" }}>
                      Dotted
                    </Radio.Button>
                    <Radio.Button value='double' style={{ textDecoration: "double" }}>
                      Double
                    </Radio.Button>
                    <Radio.Button value='wavy' style={{ textDecoration: "wavy" }}>
                      Wavy
                    </Radio.Button>
                  </Radio.Group>
                </Form.Item>
                <Form.Item
                  label='Text Decoration Color'
                  name={NAMEPATH_ITEMS_FORM.decorationColor}
                  rules={[
                    {
                      message: "Please input Text Decoration Color in HEX format!",
                      pattern: new RegExp("^#(?:[0-9a-fA-F]{3}){1,2}$"),
                    },
                  ]}
                  wrapperCol={{ span: 9 }}
                >
                  <ReporterColorPicker form={formItems} pathKey={"decorationColor"} />
                </Form.Item>
              </>
            )}
          </>
        )
      }
    </>
  );
};

export default ReporterItemsTextForm;
