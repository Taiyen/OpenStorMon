import { json } from '@codemirror/lang-json';
import { vscodeDark } from '@uiw/codemirror-theme-vscode';
import CodeMirror from '@uiw/react-codemirror';
import { Form } from 'antd';
import { FC, ReactNode } from 'react';
import { ThemeUtil } from 'src/util/ThemeUtil';

const { Item } = Form;

const IntegrationsJsonEditor: FC<{ label: ReactNode; path: string; }> = ({
  label,
  path,
}) => {

  const validateJSON = (_, value: string) => {
    if (!value) {
      return Promise.resolve();
    }
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed === 'object' || Array.isArray(parsed)) {
        return Promise.resolve();
      }
      return Promise.reject(new Error('Body must be a JSON object.'));
    } catch {
      return Promise.reject(new Error('Body is not valid JSON.'));
    }
  };

  return (
    <Item
      labelCol={{ span: 3 }}
      wrapperCol={{ span: 21 }}
      label={label}
      name={path}
      rules={[
        {
          validator: validateJSON,
        },
      ]}
    >
      <CodeMirror
        extensions={[json()]}
        theme={ThemeUtil.isDarkMode() ? vscodeDark : 'light'}
        minHeight="100px"
        maxHeight="500px"
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          highlightActiveLine: true,
        }}
        placeholder={`{

}`}
      />
    </Item>
  );
};

export default IntegrationsJsonEditor;
