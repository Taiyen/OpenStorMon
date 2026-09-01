import { BOX_TYPE } from "@const/pageResponse.constants";
import { FourGraphBox, Metric } from "@dto/pageResponse.dto";
import FourGraphPart from "@parts/graph/FourGraphPart";
import { Form } from "antd";
import { FC, useState } from "react";
import { GraphType } from "src/component/graph/GraphTypes";
import { XmGraph } from "src/component/graph/XmGraph";
import { defaultRule } from "src/component/selectItems/XmRule";
import { RuleGroup } from "src/component/selectItems/XmRuleList";

interface RuleItem {
  rule: RuleGroup;
  subsystem: string;
  class: string;
  hw_type: string;
}

const plotlyHolderEl = document.getElementById('xm-plotly-holder')

const Sunburst: FC = () => {
  const [form] = Form.useForm<RuleItem>();
  const [initial] = useState<RuleItem>({ rule: defaultRule, class: 'virtualization', hw_type: 'vmware', subsystem: 'vm' });

  return <div>
    {/* <TabsSticky
      className="xm-base-tabs"
      items={[
        {
          key: '1',
          label: '1',
          children: <div>
            <Form form={form} initialValues={initial}>
              {initial.class && <><Rule cls={initial.class} hw_type={form.getFieldValue('hw_type')} subsystem={form.getFieldValue('subsystem')} noTagMode mountPoint={['rule']} /> <PreviewRuleForm /></>}
            </Form>
            <Button onClick={e => {
              form.setFieldValue('rule', defaultRule);
            }}>Click</Button>
            <Button onClick={e => {

              form.resetFields();

            }}>Click2</Button>
          </div>
        },
        {
          key: '2',
          label: '2',
          children: <Suspense fallback={<Spinner />}><FourGraphPart box={box} url="" /></Suspense>
        },
        {
          key: '3',
          label: '3',
          children:  */}
    {/* <Row>
      <Col xl={12}>
        <XmGraph box={box} end={Date.now() / 1000} start={(Date.now() - 1000 * 60 * 60 * 24) / 1000} interval="day" type={GraphType.regular} />
      </Col>
      <Col xl={12}>
        <LazyLoadComponent>
          <XmGraph box={box} end={Date.now() / 1000} start={(Date.now() - 1000 * 60 * 60 * 24) / 1000} type={GraphType.regular} />
        </LazyLoadComponent>
      </Col>
      <Col xl={12}>
        <LazyLoadComponent>
          <XmGraph box={box} end={Date.now() / 1000} start={(Date.now() - 1000 * 60 * 60 * 24) / 1000} type={GraphType.regular} />
        </LazyLoadComponent>
      </Col>
      <Col xl={12}>
        <LazyLoadComponent>
          <XmGraph box={box} end={Date.now() / 1000} start={(Date.now() - 1000 * 60 * 60 * 24) / 1000} type={GraphType.regular} />
        </LazyLoadComponent>
      </Col>
    </Row> */}

    <XmGraph box={box} end={Date.now() / 1000} start={(Date.now() - 1000 * 60 * 60 * 24) / 1000} interval="day" type={GraphType.regular} />

    <FourGraphPart box={box} url="" />
    {/*
        }
      ]

      } /> */}


  </div>;
}

const box: FourGraphBox = {
  "type": BOX_TYPE.FourGraphBox,
  "metrics": [
    {
      "metric": "cpu_utilization_percent",
      "metricTypeLabel": "CPU Percent",
      "metricType": "cpu_percent",
      "unit": "percent",
      "shortcut": "%",
      "defaultPrecision": 0,
      "minY": [35, 50],
      "maxY": true,
      "stackable": false,
      "longLabel": "CPU %",
      "label": "Usage",
      "defaultPrefix": null,
      "type": "line",
      "stacked": false,
      "order": 0,
      "aggregate": "items"
    } as Metric
  ],
  "uuids": [
    "vmware_32a32979-81a3-4f89-a276-f7a502fab7c5_9_esxi_host-7430",
    "vmware_32a32979-81a3-4f89-a276-f7a502fab7c5_9_esxi_host-1088",
    "vmware_32a32979-81a3-4f89-a276-f7a502fab7c5_9_esxi_host-1140",
    "vmware_32a32979-81a3-4f89-a276-f7a502fab7c5_9_esxi_host-6561",
    "vmware_32a32979-81a3-4f89-a276-f7a502fab7c5_9_esxi_host-1009"
  ],
  "aggregated": true,
  "label": "ESXi",
  "parent": {
    "label": "Cluster",
    "subsystem": "cluster"
  }

};

export default Sunburst;