import { UploadOutlined } from '@ant-design/icons';
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { GcloudProps } from '@hostcfgs/gcloud.data';
import { Button, Card, Form, Upload, UploadProps } from 'antd';
import { NamePath } from "antd/es/form/interface";
import React from 'react';
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';

export default class Gcloud extends AbstractPlatform<GcloudProps> {

  protected installUrl = "https://xormon.com/install-cloud.php#GoogleCloud";

  constructor(props) {
    super(props, HwTypeKey.GCLOUD, GcloudProps);
  }

  uploadProps: UploadProps = {
    accept: ".json",
    maxCount: 999,
    beforeUpload: (file, fileList) => {
      if (!file.name.endsWith('.json')) {
        console.error(`${file.name} is not a *.json file`);
        return Upload.LIST_IGNORE;
      }


      const fileReader = new FileReader();

      if (this.isEdit() && this.uploadProps.maxCount !== 1000) {
        //use this to clear current credetials just once when cfg is in edit
        this.uploadProps.maxCount = 1000;
        this.formRef.current.setFieldValue("credentials" as NamePath, []);
        this.setState(prevState => {
          return {
            ...prevState,
            cfgInEdit: {
              ...prevState.cfgInEdit,
              data: {
                ...prevState.cfgInEdit.data,
                credentials: []
              }
            }
          };
        });
      }

      fileReader.onload = (e) => {

        if (e.target.result instanceof ArrayBuffer) {
          const result = JSON.parse(JSON.stringify(e.target.result));
          this.setState(prevState => {
            this.formRef.current.setFieldValue("data", { ...this.state.cfgInEdit.data, credentials: [...prevState.cfgInEdit.data.credentials, result] });
            this.formRef.current.setFieldValue("credentials" as NamePath, [...prevState.cfgInEdit.data.credentials, result]);
            return {
              ...prevState,
              cfgInEdit: {
                ...prevState.cfgInEdit,
                data: {
                  ...prevState.cfgInEdit.data,
                  credentials: [
                    ...prevState.cfgInEdit.data.credentials,
                    result
                  ]
                }
              }
            };
          });
        } else {
          const result = JSON.parse(e.target.result);
          this.setState(prevState => {
            this.formRef.current.setFieldValue("data", { ...this.state.cfgInEdit.data, credentials: [...prevState.cfgInEdit.data.credentials, result] });
            this.formRef.current.setFieldValue("credentials" as NamePath, [...prevState.cfgInEdit.data.credentials, result]);
            return {
              ...prevState,
              cfgInEdit: {
                ...prevState.cfgInEdit,
                data: {
                  ...prevState.cfgInEdit.data,
                  credentials: [
                    ...prevState.cfgInEdit.data.credentials,
                    result
                  ]
                }
              }
            };
          });
        }
      };
      fileReader.readAsText(file);
      return false;
    },
    onRemove: (file) => {
      const fileReader = new FileReader();

      fileReader.onload = (e) => {
        if (e.target.result instanceof ArrayBuffer) {
          const result = JSON.parse(JSON.stringify(e.target.result));
          this.setState(prevState => {
            this.formRef.current.setFieldValue("data", { ...this.state.cfgInEdit.data, credentials: this.state.cfgInEdit.data.credentials.filter((creds) => creds.private_key !== result.private_key) });
            this.formRef.current.setFieldValue("credentials" as NamePath, this.state.cfgInEdit.data.credentials.filter((creds) => creds.private_key !== result.private_key));

            return {
              ...prevState,
              cfgInEdit: {
                ...prevState.cfgInEdit,
                data: {
                  ...prevState.cfgInEdit.data,
                  credentials: this.state.cfgInEdit.data.credentials.filter((creds) => creds.private_key !== result.private_key)
                }
              }
            };
          });
        } else {
          const result = JSON.parse(e.target.result);
          this.setState(prevState => {
            this.formRef.current.setFieldValue("data", { ...this.state.cfgInEdit.data, credentials: this.state.cfgInEdit.data.credentials.filter((creds) => creds.private_key !== result.private_key) });
            this.formRef.current.setFieldValue("credentials" as NamePath, this.state.cfgInEdit.data.credentials.filter((creds) => creds.private_key !== result.private_key));

            return {
              ...prevState,
              cfgInEdit: {
                ...prevState.cfgInEdit,
                data: {
                  ...prevState.cfgInEdit.data,
                  credentials: this.state.cfgInEdit.data.credentials.filter((creds) => creds.private_key !== result.private_key)
                }
              }
            };
          });
        }
      };
      fileReader.readAsText(file.originFileObj);
    },
    multiple: true,
  };

  protected getFormItems(cfg: HostCfgItem<GcloudProps>): React.ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item
          label='Credentials'
          name="credentials"
          rules={[{ required: !this.isEdit(), message: 'Please select credentials file!', }]}
        >
          <Upload
            {...this.uploadProps}
          >
            <Button
              className='xm-card-button'
              icon={<UploadOutlined />}
            >
              {this.isEdit() && "Keep current by not uploading"}
              {!this.isEdit() && "Select File"}
            </Button>
            <span style={{ marginLeft: "1em" }}>file type: *.json</span>
          </Upload>
          <span></span>
        </Form.Item>
        {this.state.cfgInEdit?.data.credentials && this.state.cfgInEdit.data.credentials.length > 0 &&
          <Card
            className='xm-hostcfg-gcloud-credentials-card'
            title={this.isEdit() && this.uploadProps.maxCount !== 1000 ? "Current Service Accounts" : "Uploaded Service Accounts"}
          >
            {
              this.state.cfgInEdit.data.credentials.map((cred) =>
                <span key={cred.client_email}>{cred.client_email}</span>
              )
            }
          </Card>
        }
      </Card>
    </>;
  }
}
