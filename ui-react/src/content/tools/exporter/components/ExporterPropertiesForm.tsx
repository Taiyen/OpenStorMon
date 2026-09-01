import { PlusOutlined } from '@ant-design/icons';
import { Button, Divider, Form } from 'antd';
import { FC, ReactElement, useCallback, useEffect, useMemo, useState } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { IProperties } from '../interfaces/interfacesForm';

interface Props {
  propertiesPath: string[];
  optionsProperties: IProperties[];
  isLoadingProperties: boolean;
  isPropertiesDisabled: boolean;
}

const ExporterPropertiesForm: FC<Props> = ({
  propertiesPath,
  optionsProperties,
  isLoadingProperties,
  isPropertiesDisabled,
}) => {
  const form = Form.useFormInstance();
  const [showAll, setShowAll] = useState<boolean>(false);

  const hasMandatoryProperties = useMemo<boolean>(() => {
    return optionsProperties?.some((prop) => prop.isMandatory);
  }, [optionsProperties]);

  const hasHiddenOptions = useMemo<boolean>(() => {
    if (!optionsProperties?.length || !hasMandatoryProperties) return false;
    const mandatoryCount = optionsProperties.filter((prop) => prop.isMandatory).length;
    return mandatoryCount < optionsProperties.length;
  }, [optionsProperties, hasMandatoryProperties]);

  useEffect(() => {
    if (!hasMandatoryProperties) {
      setShowAll(true);
      return;
    }
    setShowAll(false);
  }, [optionsProperties, hasMandatoryProperties]);

  useEffect(() => {
    if (!optionsProperties?.length || !hasMandatoryProperties) return;
    const selectedValues: string[] = form.getFieldValue(propertiesPath);
    if (!selectedValues?.length) return;
    const hasNonMandatorySelected = selectedValues.some((selectedValue) => {
      const property = optionsProperties.find((prop) => prop.property_name === selectedValue);
      return property && !property.isMandatory;
    });
    if (hasNonMandatorySelected) {
      setShowAll(true);
    }
  }, [optionsProperties, form, propertiesPath, hasMandatoryProperties]);

  const displayedOptions = useMemo<IProperties[]>(() => {
    if (!optionsProperties?.length) return [];
    if (showAll || !hasMandatoryProperties) {
      return optionsProperties;
    }
    return optionsProperties.filter((prop) => prop.isMandatory);
  }, [optionsProperties, showAll, hasMandatoryProperties]);

  const shouldShowLoadAll = !showAll && hasHiddenOptions && hasMandatoryProperties;

  const handleLoadAll = useCallback((): void => {
    setShowAll(true);
  }, []);

  const dropdownRender = useCallback(
    (menu: ReactElement): ReactElement => (
      <>
        {menu}
        {shouldShowLoadAll && (
          <>
            <Divider style={{ margin: 0 }} />
            <Button style={{ width: '100%' }} type='link' onClick={handleLoadAll}>
              <PlusOutlined />
              Load all
            </Button>
          </>
        )}
      </>
    ),
    [shouldShowLoadAll, handleLoadAll]
  );

  return (
    <Form.Item
      label='Properties'
      name={propertiesPath}
      rules={[{ required: true, message: 'Please select Properties!' }]}
    >
      <XmSelect
        placeholder='Select Properties'
        mode='multiple'
        allowClear
        options={displayedOptions}
        fieldNames={{ value: 'property_name' }}
        loading={isLoadingProperties}
        disabled={isLoadingProperties || !isPropertiesDisabled}
        popupRender={dropdownRender}
      />
    </Form.Item>
  );
};

export default ExporterPropertiesForm;
