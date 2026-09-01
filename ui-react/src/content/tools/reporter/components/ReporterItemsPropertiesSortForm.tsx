import { Property } from "@dto/architecture.dto";
import { Form, FormInstance } from 'antd';
import { FC, useMemo } from 'react';
import { UnitOption } from "src/util/UnitHelper";
import { NAMEPATH_ITEMS_FORM } from '../interface/constants';
import { IUpdateReportItem } from '../interface/iReporterItemsModal';
import ReporterItemsSortForm from './ReporterItemsSortForm';

interface Props {
  formItems: FormInstance<IUpdateReportItem>;
  optionsProperties: (Property | UnitOption<Property>)[];
  isLoadingProperties: boolean;
}

const ReporterItemsPropertiesSortForm: FC<Props> = ({
  formItems,
  optionsProperties,
  isLoadingProperties,
}) => {
  const propertiesValue: string[] = Form.useWatch(NAMEPATH_ITEMS_FORM.propertiesKey, formItems);

  const finalOptions = useMemo(() => {
    const normalized = optionsProperties?.map((item: any) => ({
      ...item,
      value: item.value ?? item.property_name,
      label: item.label,
    })) || [];

    return normalized.filter((item) => propertiesValue?.includes(item.value));
  }, [optionsProperties, propertiesValue]);

  return (
    <ReporterItemsSortForm
      formItems={formItems}
      options={finalOptions}
      isLoading={isLoadingProperties}
      disabled={!propertiesValue?.length}
      placeholder='Select Property'
      requiredMessage='Please select a property to sort by'
    />
  );
};

export default ReporterItemsPropertiesSortForm;
