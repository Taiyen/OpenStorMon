import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { CustomIp } from '@const/alerting.constants';
import { Button, Col, Form, FormListFieldData, FormListOperation, Input, InputNumber, Row, Space } from 'antd';
import { NamePath } from 'antd/es/form/interface';
import { useState } from 'react';
import { XmListy } from 'src/component/list/XmListy';
import { XmModal } from 'src/component/modal/XmModal';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from 'src/component/table/tableTypes';
import { IpUtil } from 'src/content/tools/alerting/cfg/IpUtil';

function formatIp(ip: CustomIp) {
  return `${ip.name}/${ip.ip}`;
}

function normalize(value: string) {
  return value?.trim().toLowerCase() ?? '';
}

/**
 * Finds entries sharing name or IP with another entry
 * @returns indexes of all occurrences of every duplicated value
 */
function findDuplicates(ips: CustomIp[]) {
  const duplicates = { names: new Set<number>(), ips: new Set<number>() };
  const firstName = new Map<string, number>();
  const firstIp = new Map<string, number>();
  ips?.forEach((ip, index) => {
    const name = normalize(ip?.name);
    if (name) {
      if (firstName.has(name)) {
        duplicates.names.add(firstName.get(name)).add(index);
      } else {
        firstName.set(name, index);
      }
    }
    const address = normalize(ip?.ip);
    if (address) {
      if (firstIp.has(address)) {
        duplicates.ips.add(firstIp.get(address)).add(index);
      } else {
        firstIp.set(address, index);
      }
    }
  });
  return duplicates;
}

/**
 * Validates the whole list, i.e. rules which cannot be checked per single entry
 * @returns messages of all broken rules
 */
function customIpsErrors(ips: CustomIp[], duplicates = findDuplicates(ips)) {
  const errors: string[] = [];
  if (!ips?.length) {
    return ['At least one IP must be included'];
  }
  const values = (indexes: Set<number>, value: (ip: CustomIp) => string) =>
    [...new Set([...indexes].map(index => value(ips[index])?.trim()))].join(', ');
  if (duplicates.names.size) {
    errors.push(`Duplicate name: ${values(duplicates.names, ip => ip.name)}`);
  }
  if (duplicates.ips.size) {
    errors.push(`Duplicate IP: ${values(duplicates.ips, ip => ip.ip)}`);
  }
  return errors;
}

export function CustomIpsPreview({ ips }: { ips: CustomIp[]; }) {
  const [tscope] = useState(() => new XmTableScope<CustomIp>());

  const columns: ColProps<CustomIp & XmTableEntry>[] = [
    {
      className: 'xm-col', title: 'Name', dataIndex: 'name', minWidth: '8em',
      sorter: (l, r) => normalize(l.name).localeCompare(normalize(r.name)),
      filter: { field: ['name'] },
    },
    {
      className: 'xm-col', title: 'IP', dataIndex: 'ip', minWidth: '8em',
      // numeric, so 10.0.0.9 sorts before 10.0.0.10; unparseable addresses go last
      sorter: (l, r) => (IpUtil.ipToNumber(l.ip) ?? Infinity) - (IpUtil.ipToNumber(r.ip) ?? Infinity),
      filter: { field: ['ip'] },
    },
  ];

  return <tscope.XmTable dataSource={ips} columns={columns} rowKey={formatIp}
    pagination={false} scroll={{ x: 'max-content', y: '80vh' }} />;
}

interface RangeState {
  first: string;
  last: string;
  prefix: string;
  startIndex: number;
  digits: number;
}

const initialRange: RangeState = { first: '', last: '', prefix: '', startIndex: 1, digits: 2 };
/** Greyed out in the empty fields, so the expected format is obvious */
const rangeExample = { first: '192.168.0.1', last: '192.168.0.10', prefix: 'CustomIP-' };

/** Lists scroll inside the modal, the cap follows the window size */
function listHeight(viewportRatio = 0.5) {
  return Math.round(window.innerHeight * viewportRatio);
}

function countIps(count: number) {
  return `${count} IP${count === 1 ? '' : 's'}`;
}

/**
 * @returns all addresses of the range and those of them not included yet
 * @throws Error when the range cannot be expanded
 */
function expandRange(range: RangeState, included: CustomIp[]) {
  const first = range.first.trim();
  const last = range.last.trim();
  const generated = IpUtil.generateCustomIps(IpUtil.expandRanges(last ? `${first}-${last}` : first), range.prefix, range.startIndex, range.digits);
  const names = new Set(included.map(ip => normalize(ip?.name)));
  const addresses = new Set(included.map(ip => normalize(ip?.ip)));
  return { generated, fresh: generated.filter(ip => !names.has(normalize(ip.name)) && !addresses.has(normalize(ip.ip))) };
}

interface IpRangeModalProps {
  open: boolean;
  /** IPs already in the list, the generated ones are added only when not included yet */
  included: CustomIp[];
  onAdd: (ips: CustomIp[]) => void;
  onCancel: () => void;
}

/**
 * Generates a whole series of named IPs at once,
 * e.g. 10.0.0.10 - 10.0.0.15 + prefix cam- => cam-01/10.0.0.10, cam-02/10.0.0.11, ...
 */
function IpRangeModal({ open, included, onAdd, onCancel }: IpRangeModalProps) {
  const [range, setRange] = useState(initialRange);
  const update = (change: Partial<RangeState>) => setRange({ ...range, ...change });

  let expanded: ReturnType<typeof expandRange> = null;
  let error: string = null;
  if (range.first.trim()) {
    try {
      expanded = expandRange(range, included);
    } catch (reason) {
      error = reason.message;
    }
  }
  const fresh = expanded?.fresh ?? [];

  function add() {
    if (!fresh.length) {
      return;
    }
    onAdd(fresh);
    // the next series continues where this one ended, the naming is kept
    setRange({ ...range, first: '', last: '', startIndex: range.startIndex + expanded.generated.length });
  }

  function previewMessage() {
    if (!fresh.length) {
      return 'All generated IPs are already included';
    }
    const skipped = expanded.generated.length - fresh.length;
    return `${countIps(fresh.length)} will be added` + (skipped ? `, ${countIps(skipped)} already included` : '');
  }

  return <XmModal open={open} title="IP Range" className="xm-ip-range-modal" onCancel={onCancel} onOk={add}
    okText={`Add ${countIps(fresh.length)}`} okButtonProps={{ disabled: !fresh.length }}>
    <Form labelCol={{ span: 7 }} wrapperCol={{ span: 17 }} onFinish={add}>
      <Form.Item label="First IP">
        <Input value={range.first} onChange={e => update({ first: e.target.value })} placeholder={rangeExample.first} autoFocus />
      </Form.Item>
      <Form.Item label="Last IP">
        <Input value={range.last} onChange={e => update({ last: e.target.value })} placeholder={rangeExample.last}
          title="Optional, a single IP is added without it" />
      </Form.Item>

      <div className="xm-ip-range-section">Name pattern</div>
      <Form.Item label="Name prefix">
        <Input value={range.prefix} onChange={e => update({ prefix: e.target.value })} placeholder={rangeExample.prefix}
          title="Name part before the index" />
      </Form.Item>
      <Form.Item label="Index start">
        <InputNumber value={range.startIndex} onChange={value => update({ startIndex: value })} min={0}
          title="Index appended to the name of the first generated IP" />
      </Form.Item>
      <Form.Item label="Digits">
        <InputNumber value={range.digits} onChange={value => update({ digits: value })} min={1} max={6}
          title="Length of the index, 2 digits generate 01 instead of 1" />
      </Form.Item>

      <div className="xm-ip-range-section">Preview</div>
      {error ? <div className="xm-custom-ips-message xm-custom-ips-error">{error}</div>
        : !expanded ? <div className="xm-custom-ips-message">Enter the first IP, the last one is optional</div>
          : <>
            <XmListy<CustomIp> size="small" items={fresh} rowKey={ip => ip.ip} itemRender={formatIp} empty={null}
              height={listHeight(0.3)} cardProps={{ size: 'small', className: 'xm-ip-range-preview' }} />
            <div className="xm-custom-ips-message">{previewMessage()}</div>
          </>}
    </Form>
  </XmModal>;
}

/**
 * Editable list of unique custom IP addresses, single ones added by hand or whole series through {@link IpRangeModal}
 */
export function CustomIps({ name }: { name: NamePath; }) {
  const [rangeOpen, setRangeOpen] = useState(false);
  const ips: CustomIp[] = Form.useWatch(name) ?? [];
  const duplicates = findDuplicates(ips);

  return <Form.List name={name} rules={[{
    validator: (_rule, value: CustomIp[]) => {
      const errors = customIpsErrors(value);
      return errors.length ? Promise.reject(new Error(errors.join('; '))) : Promise.resolve();
    }
  }]}>
    {(fields: FormListFieldData[], op: FormListOperation) => <>
      <IpRangeModal open={rangeOpen} included={ips} onCancel={() => setRangeOpen(false)}
        onAdd={fresh => {
          fresh.forEach(ip => op.add(ip));
          setRangeOpen(false);
        }} />

      <XmListy<FormListFieldData> size="small" items={fields} rowKey={field => field.key} height={listHeight()}
        cardProps={{
          style: { marginBottom: '1em' }, size: 'small', title: 'Custom IPs',
          extra: <Space>
            <Button className="xm-custom-ips-add" onClick={() => op.add(undefined, 0)}><PlusOutlined /> Add IP</Button>
            <Button className="xm-custom-ips-add-range" onClick={() => setRangeOpen(true)}>Add range</Button>
          </Space>
        }}
        itemRender={({ key, name: index, ...restField }) =>
          <Row key={key} className="xm-form-smaller xm-form-no-message">
            <Col flex="auto">
              <Form.Item {...restField} wrapperCol={{ span: 23 }} name={[index, 'name']} rules={[{ required: true, whitespace: true }]}
                className={duplicates.names.has(index) ? 'xm-custom-ips-duplicate' : null}>
                <Input placeholder="name" />
              </Form.Item>
            </Col>
            <Col flex="auto">
              <Form.Item {...restField} wrapperCol={{ span: 23 }} name={[index, 'ip']} rules={[{ required: true, whitespace: true }]}
                className={duplicates.ips.has(index) ? 'xm-custom-ips-duplicate' : null}>
                <Input placeholder="IP to include" />
              </Form.Item>
            </Col>
            <MinusCircleOutlined title="Remove IP" onClick={() => op.remove(index)} />
          </Row>} />
      {customIpsErrors(ips, duplicates).map(message => <div key={message} className="xm-custom-ips-message xm-custom-ips-error">{message}</div>)}
    </>}
  </Form.List>;
}
