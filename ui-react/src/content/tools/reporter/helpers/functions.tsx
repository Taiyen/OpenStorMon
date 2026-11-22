import { ExclamationCircleOutlined } from '@ant-design/icons';
import { IHwTypeBase, Subsystem } from '@dto/architecture.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { Dispatch, SetStateAction } from 'react';
import { GLOB } from "src/util/Glob";
import { ISavedReport } from '../interface/iReporterItemsModal';

export const returnHwTypeLabelFromArray = (array: IHwTypeBase[], str: string) =>
  str && array.find((element) => element.hw_type === str)?.label;

export const returnCustomGroupLabelFromArray = (array: CustomGroup[], str: string) =>
  str && array.find((element) => element.custom_group_id === str)?.label;

export const returnSubsystemLabelFromArray = (array: Subsystem[], str: string) =>
  str && array.find((element) => element.subsystem === str)?.label;

export const showUnSaveModal = (
  setIsOpenForm: Dispatch<SetStateAction<boolean>>,
  setIsGenerate: Dispatch<SetStateAction<boolean>>,
  setDataReport?: Dispatch<SetStateAction<ISavedReport>>
) => {
  GLOB.app.modal.confirm({
    title: 'Exit without saving?',
    icon: <ExclamationCircleOutlined />,
    content: 'All changes will be lost.',
    okText: 'Ok',
    cancelText: 'Cancel',
    onOk: () => {
      setIsOpenForm(false);
      setIsGenerate(false);
      setDataReport?.(null);
    },
  });
};

export const optionsArray = (object: unknown) =>
  Object.entries(object).map(([value, label]) => ({ value, label }));
