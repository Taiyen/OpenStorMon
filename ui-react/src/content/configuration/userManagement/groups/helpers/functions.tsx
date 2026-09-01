import { ExclamationCircleOutlined } from '@ant-design/icons';
import { Dispatch, SetStateAction } from 'react';
import { GLOB } from "src/util/Glob";
import { CheckedNodesPosition } from '../interfaces/types';

export const isValidateWhiteSpace = (value: string): boolean => {
  return !value?.trim();
};

export const showUnSaveModalACL = (
  setIsOpenForm: Dispatch<SetStateAction<boolean>>,
  setIsGenerate: Dispatch<SetStateAction<boolean>>,
  setCheckedKeysManagesGroup?: Dispatch<SetStateAction<string[]>>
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
      !!setCheckedKeysManagesGroup && setCheckedKeysManagesGroup([]);
    },
  });
};

export const filterHwTypeNodes = (hwTypeNodesGroupNew: CheckedNodesPosition[], classNodesGroupNew: CheckedNodesPosition[]) => {
  const excludeKeys = new Set<string>();
  classNodesGroupNew?.forEach((classObj) => {
    if (classObj?.pos?.length === 3 && classObj?.node?.children) {
      classObj.node.children.forEach((child) => {
        if (child?.key) {
          excludeKeys.add(String(child.key));
        }
      });
    }
  });

  return hwTypeNodesGroupNew
    ?.map((node) => node.node.key)
    .filter((key) => !excludeKeys.has(String(key)));
};
