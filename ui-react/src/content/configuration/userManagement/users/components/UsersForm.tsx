import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { SettingKey } from "@dto/settings.dto";
import { UpdateLoggedUserDTO, UserBase, UserDTO, UserResponseDTO } from "@dto/usersResponse.dto";
import { Button, Checkbox, Form, Input, Space } from "antd";
import { AxiosError } from "axios";
import { FC, useEffect, useState } from "react";
import { PasswordUtil } from "src/common/util/PasswordUtil";
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from "src/component/select/XmSelect";
import { Log } from "src/service/log.service";
import { getSettings } from "src/service/settings.service";
import { GLOB } from "src/util/Glob";
import { PasswordUtil as PasswordUtilUI } from "src/util/PasswordUtil";
import { postApi, putApi } from "src/util/apiCalls";
import { XmInputPassword } from "../../../../../component/inputPassword/XmInputPassword";
import { isValidateWhiteSpace } from "../../groups/helpers/functions";
import { useUsersGroupsStore, useUsersStore } from "../../store/storeUserManagement";
import { URL_USER_MANAGEMENT } from "../../store/usersGroupsStore";
import { timeZoneList } from "../constants/usersConstants";

type myUserBase = { confirm: string; } & UserBase;

interface IRegisterUserDTO extends UserBase {
  groups_id?: number[];
}

const UsersForm: FC = () => {
  const usersData = useUsersGroupsStore(s => s.usersData);
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const selectedUserId = useUsersStore(s => s.selectedUserId);
  const selectedUserData = useUsersStore(s => s.selectedUserData);
  const isCreateUserMode = useUsersStore(s => s.isCreateUserMode);
  const defaultTimezone = useUsersStore(s => s.defaultTimezone);
  const setIsUserModalOpen = useUsersStore(s => s.setIsUserModalOpen);
  const setSelectedUserId = useUsersStore(s => s.setSelectedUserId);
  const isUserModalOpen = useUsersStore(s => s.isUserModalOpen);

  const [isLoadingSubmit, setIsLoadingSubmit] = useState(false);

  const { username, timezone } = selectedUserData || {};
  const initialTimeZone = isCreateUserMode ? defaultTimezone : timezone;

  const [form] = Form.useForm<UserBase>();
  const passwordValue = Form.useWatch("password", form);
  const [passwordRules, setPasswordRules] = useState({});
  const isRequiredPassword = !!isCreateUserMode || !!passwordValue?.length;

  useEffect(() => {
    form.resetFields();
    void getSettings(SettingKey.PASSWORD.PREFIX).then(response => {
      const defaults = PasswordUtil.getDefaults();
      const settings = response.data.data;
      SettingKey.PASSWORD.reType(settings);
      for (const setting in defaults) {
        settings[setting] = settings[setting] ?? defaults[setting];
      }
      setPasswordRules(settings);
    });
    if (!isCreateUserMode) {
      form.setFieldsValue(selectedUserData);
    } else {
      form.setFieldValue("timezone", initialTimeZone);
    }
  }, [isUserModalOpen]);

  const isValidateName = (
    value: string,
    state: UserDTO[],
    isCreateUserMode: boolean,
    editValue: string
  ): boolean => {
    if (!value.trim()) {
      return true;
    }
    if (isCreateUserMode) {
      return state.some((element) => element.username === value);
    }
    if (!isCreateUserMode && editValue !== value) {
      return state.some((element) => element.username === value);
    }
  };

  const onFinish = async (values: myUserBase) => {
    setIsLoadingSubmit(true);

    const tmpAPI = isCreateUserMode ? URL_USER_MANAGEMENT.USERS : URL_USER_MANAGEMENT.USERS + selectedUserId;
    const tmpObj = isCreateUserMode
      ? {
        active: true,
        groups_id: [] as number[],
        configuration: { showReleaseNotes: true },
      }
      : { user_id: +selectedUserId };
    const tmpLogText = isCreateUserMode ? "User created successfully!" : "User edited successfully!";
    const tmpValues = { ...values, ...tmpObj };
    delete tmpValues.confirm;
    if (!tmpValues?.password?.length) {
      delete tmpValues.password;
    }

    try {
      const response = await (isCreateUserMode
        ? postApi<UserResponseDTO, IRegisterUserDTO>(tmpAPI, tmpValues)
        : putApi<UserResponseDTO, UpdateLoggedUserDTO>(tmpAPI, tmpValues));

      const { user_id } = response.data.data;
      setSelectedUserId(user_id.toString());

      Log.success(tmpLogText);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      await getDataUsersGroups();
      setIsUserModalOpen(false);
      setIsLoadingSubmit(false);
    }
  };

  const onCancelModal = () => {
    setIsUserModalOpen(false);
  };

  return (
    <XmModal
      title={isCreateUserMode ? "Create new User" : `Edit ${username}`}
      open={isUserModalOpen}
      onCancel={onCancelModal}
      onOk={() => form.submit()}
      footer={null}
      width={550}
      mask={XmModal.MASK_NOT_CLOSABLE}
    >
      <Form
        form={form}
        className="xm-form-validation"
        labelCol={{ span: 7 }}
        wrapperCol={{ span: 17 }}
        onFinish={onFinish}
        disabled={isLoadingSubmit}
        autoComplete='off'
        initialValues={{ timezone: initialTimeZone }}
      >
        <Form.Item
          label='Username'
          name='username'
          rules={[
            isCreateUserMode
              ? {
                validator: (_, value) => {
                  if (isValidateWhiteSpace(value as string)) {
                    return Promise.reject(new Error("Please, no white spaces"));
                  }
                  if (isValidateName(value as string, usersData, isCreateUserMode, username)) {
                    return Promise.reject(new Error("Please provide a unique name for User"));
                  }
                  return Promise.resolve();
                },
              }
              : {},
            { required: true, message: "Please input Name of User!" },
            GLOB.TitleCharactersValidatorRule,
          ]}
        >
          <Input
            placeholder='Please input User name'
            allowClear
            maxLength={70}
            disabled={!isCreateUserMode}
          />
        </Form.Item>
        <Form.Item
          label='Email'
          name={"email"}
          rules={[
            {
              type: "email",
              message: "The input is not valid E-mail!",
            },
          ]}
        >
          <Input placeholder='Please input E-mail' allowClear maxLength={150} />
        </Form.Item>
        <Form.Item
          label='Time zone'
          name={"timezone"}
          rules={
            isCreateUserMode
              ? [
                {
                  type: "string",
                  required: true,
                  message: "Please select Time zone!",
                },
              ]
              : []
          }
        >
          <XmSelect
            placeholder='Please select Time zone!'
            options={timeZoneList.map((el) => ({
              value: el,
              label: el,
            }))}
            showSearch
            ignoreReadonly
          />
        </Form.Item>
        <Form.Item
          name={"password"}
          label='Password'
          rules={[
            {
              required: isRequiredPassword,
              message: "Please input your password!",
            },
            ({ getFieldValue }) => ({
              validator: (_, value) => (!value || PasswordUtil.isStrong(value, passwordRules)) ? Promise.resolve() : Promise.reject(new Error()),
              message: PasswordUtilUI.getPasswordValidationMessage(getFieldValue("password") || "", passwordRules)
            })
          ]}
          hasFeedback
        >
          <XmInputPassword placeholder='Enter password' autoComplete='new-password' />
        </Form.Item>

        <Form.Item
          name='confirm'
          label='Confirm Password'
          dependencies={["password"]}
          hasFeedback
          rules={[
            {
              required: isRequiredPassword,
              message: "Please confirm your password!",
            },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue("password") === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error("Passwords do not match"));
              },
            }),
          ]}
        >
          <XmInputPassword placeholder='Confirm password' autoComplete='new-password' />
        </Form.Item>

        <Form.Item
          name="passwordNeverExpires"
          label='Password never expires'
          valuePropName="checked"
        >
          <Checkbox />
        </Form.Item>

        {isCreateUserMode && (
          <Form.Item
            name="readonly"
            label='Read-only'
            valuePropName="checked"
          >
            <Checkbox />
          </Form.Item>
        )}

        <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
          <Space size={10} style={{ float: 'right' }}>
            <Button onClick={onCancelModal} htmlType='button'>
              Cancel
            </Button>
            <Button type='primary' htmlType='submit' loading={isLoadingSubmit}>
              {isCreateUserMode ? "Create User" : "Save"}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default UsersForm;
