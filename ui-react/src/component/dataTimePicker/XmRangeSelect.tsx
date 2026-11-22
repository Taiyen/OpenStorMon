import { DownOutlined } from '@ant-design/icons';
import { Button, Dropdown, MenuProps } from 'antd';

interface XmRangeSelectProps {
  onSelect: (range: number) => void;
  onOpenChange?: (open: boolean) => void;
}

const XmRangeSelect = ({ onOpenChange, onSelect }: XmRangeSelectProps) => {
  const handleSelectItem = ({ key }: { key: string; }) => {
    onSelect(+key);
  };

  return (
    <div className='past-picker-dropdown-footer'>
      <Dropdown menu={menu(handleSelectItem)} trigger={["click"]} onOpenChange={onOpenChange} classNames={{ root: 'range-select-for-data-time' }} destroyOnHidden>
        <Button>
          Range
          <DownOutlined />
        </Button>
      </Dropdown>
    </div>
  );
};

const menu = (onClick: ({ key }: { key: string; }) => void): MenuProps => {
  return {
    onClick,
    items: [...ITEMS]
  };
};

const ITEMS = [
  {
    label: 'last hour',
    key: '3600000',
  },
  {
    label: 'last day',
    key: '86400000',
  },
  {
    label: 'last week',
    key: '604800000',
  },
  {
    label: 'last year',
    key: '31556926000',
  },
] as const;
export default XmRangeSelect;