import { TIMESERIES_TOP_ORDER } from "@const/timeseriesRequest.contants";
import { TimeseriesTopOrder } from "@dto/timeseriesRequest.dto";
import { Button, InputNumber, ModalFuncProps, Slider } from "antd";
import { FC, useEffect, useMemo, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from "src/component/select/XmSelect";
import { XmAsyncButton } from "../../asyncButton/XmAsyncButton";

interface TopItemsModalState extends ModalFuncProps {
  order: TimeseriesTopOrder;
  count: number;
  maxCount: number;
  onConfirm: (count: number, order: TimeseriesTopOrder) => Promise<void>;
  onCancel: (...args: unknown[]) => unknown;
}

export const TopItemsModal: FC<TopItemsModalState> = ({ maxCount, count, onConfirm, ...props }) => {
  const currentCount = useMemo(() => Math.min(maxCount, count), [count, maxCount]);
  const [nextItems, setNextItems] = useState(0);
  const [order, setOrder] = useState(props.order);

  useEffect(() => {
    setNextItems(currentCount);
  }, [currentCount]);

  return <XmModal title="Load items" closable={false} footer={<>
    <Button onClick={e => props.onCancel()}>Cancel</Button>
    <XmAsyncButton type='primary' onClickAsync={e => onConfirm(nextItems, order)}>Load {nextItems}</XmAsyncButton>
    <XmAsyncButton type='primary' onClickAsync={e => onConfirm(maxCount, order)}>Load all {maxCount}</XmAsyncButton>
  </>} onOk={() => onConfirm(nextItems, order)} {...props}>
    <label>Top items to load: <InputNumber<number> min={1} max={maxCount} value={nextItems} onChange={setNextItems} /></label>
    <label style={{ marginLeft: '1em' }}>Order by: <XmSelect ignoreReadonly defaultValue={order} onChange={(value, option) => setOrder(value)}
      options={Object.values(TIMESERIES_TOP_ORDER).map(o => ({ value: o, label: o.toUpperCase() }))} />
    </label>
    <label style={{ margin: '0.5em 0 0 1em', color: 'gray', float: 'right', }}>Currently loaded: {currentCount || maxCount}</label>
    <Slider min={1} max={maxCount} value={nextItems} onChange={setNextItems}
      marks={{
        //[state.loadedItems]: 'Current ' + state.loadedItems,
        [maxCount]: <span style={{ marginLeft: '-0.5em' }}>{maxCount}</span>
      }} />
  </XmModal>;
};