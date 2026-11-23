import { UploadOutlined } from "@ant-design/icons";
import { Button, Card, Checkbox, Form, Input, Radio, RadioChangeEvent, Upload, UploadFile, UploadProps } from "antd";
import { CheckboxChangeEvent } from "antd/es/checkbox";
import React, { FC, useState } from "react";
import { HostCfgCardProps } from "src/data/props";
import { Log } from "src/service/log.service";


interface Props {
  title: string;
  type: string;
  isChecked: boolean;
  setIsChecked: React.Dispatch<React.SetStateAction<boolean>>;
  setUploadFile: React.Dispatch<React.SetStateAction<UploadFile>>;
  isGPGFile: boolean;
}

interface CheckboxProps {
  title: string;
  onChange: (e: CheckboxChangeEvent) => void;
  value: boolean;
}

const ImportCheckBox: FC<CheckboxProps> = (props) => {

  const { title, onChange, value } = props;

  return (
    <>
      {title}
      <Checkbox
        className="checkBox"
        checked={value}
        onChange={onChange}
      />
    </>
  );

};

export const ImportTypeCard: FC<Props> = (props) => {

  const { title, type, isChecked, setIsChecked, isGPGFile, setUploadFile } = props;

  const fullName = type === "lpar" ? "LPAR2RRD" : "STOR2RRD";

  const [choice, setChoice] = useState("a");
  const [uploadIsGPG, setUploadIsGPG] = useState(true);

  const handleChoice = (e: RadioChangeEvent) => {
    setChoice(e.target.value);
    if (e.target.value === "a") {
      setUploadFile(null);
    }
  };

  const propsUpload: UploadProps = {

    onChange: (info) => {
      if (info.file.status === 'done') {
        Log.info(`${info.file.name} file uploaded successfully`);
      } else if (info.file.status === 'error') {
        Log.error(`${info.file.name} file upload failed.`);
      }
    },

    onRemove: (file) => {
      setUploadFile(null);
    },

    beforeUpload: (file) => {
      const isValidType = file.name.endsWith(".gpg") || file.name.endsWith(".json");
      setUploadIsGPG(file.name.endsWith(".gpg"));
      if (!isValidType) {
        Log.error(`${file.name} is not a *.gpg or *.json file.`);
      } else {
        setUploadFile(file);
      }
      return false;
    }
  };

  return (
    <Card
      title={
        <ImportCheckBox
          title={title}
          onChange={(e) => setIsChecked(e.target.checked)}
          value={isChecked}
        />
      }
      {...HostCfgCardProps}
      styles={{ body: { paddingLeft: "1em" } }}
    >
      {isChecked &&
        <>
          <Radio.Group onChange={handleChoice} value={choice}>
            <Radio.Button value="a">Appliance</Radio.Button>
            <Radio.Button value="f">File Upload</Radio.Button>
          </Radio.Group>
          {
            choice === "a"
              ? <>
                <Card
                  title={"Appliance"}
                  {...HostCfgCardProps}
                  styles={{ body: { paddingLeft: "1em" } }}
                >
                  <Form.Item
                    label={"URL"}
                    name={type + "_address"}
                    rules={[{ required: true, message: fullName + " IP address is required" }]}
                    extra={<span>Open {fullName} web UI in a new window, copy and paste the URL.
                      Example: http://192.168.0.1/lpar2rrd/?menu=ea7021f&amp;tab=undefined</span>}
                  >
                    <Input />
                  </Form.Item>
                  <Form.Item
                    label={"Username"}
                    name={type + "_username"}
                  >
                    <Input />
                  </Form.Item>
                  <Form.Item
                    label={"Password"}
                    name={type + "_password"}
                    extra={<span>Leave user and password blank, if you do not use credentials to log to web UI.</span>}
                  >
                    <Input
                      type="password"
                      autoComplete='new-password'
                    />
                  </Form.Item>
                </Card>
                <Card
                  title={"Configuration file"}
                  {...HostCfgCardProps}
                  styles={{ body: { paddingLeft: "1em" } }}
                >

                  <Form.Item
                    label={"Configuration Filename"}
                    name={type + "_file"}
                    rules={[{ required: true, message: fullName + " configuration file name is required" }]}
                  >
                    <Input />
                  </Form.Item>
                  <Form.Item
                    label={"Passphrase"}
                    name={type + "_passphrase"}
                    rules={[{ required: isGPGFile, message: fullName + " passphrase is required" }]}
                  >
                    {isGPGFile
                      ?
                      <Input
                        type="password"
                        autoComplete="new-password"
                      />
                      :
                      <span>File is not passphrase protected</span>
                    }
                  </Form.Item>
                </Card>
              </>
              : <Card
                title={"File Upload"}
                {...HostCfgCardProps}
                styles={{ body: { paddingLeft: "1em" } }}
              >
                <Form.Item
                  label={"File"}
                  name={type + "_upload_file"}
                  rules={[{ required: true, message: fullName + "import file is required" }]}
                >
                  <Upload maxCount={1} {...propsUpload}>
                    <Button className='xm-vmware-container' icon={<UploadOutlined />}>
                      Select File
                    </Button>
                  </Upload>
                </Form.Item>
                <Form.Item
                  label={"Passphrase"}
                  name={type + "_passphrase"}
                  rules={[{ required: uploadIsGPG, message: fullName + " passphrase is required" }]}
                >
                  {uploadIsGPG ?
                    <Input
                      type="password"
                      autoComplete="new-password"
                    />
                    :
                    <span>File is not passphrase protected</span>
                  }
                </Form.Item>
              </Card>
          }
        </>
      }
    </Card>
  );
};