import { ClassKey } from "@const/class.constants";
import { IMPORT_TYPE } from "@const/import.constants";
import { ImportAuth, ImportResult, LparStorImportAuth } from "@dto/import.dto";
import { VendorsWithModelsResponseDTO, VendorWithModelsDTO } from "@dto/vendor.dto";
import { Form, Tabs, UploadFile } from "antd";
import { RcFile } from "antd/es/upload";
import React, { FC, useEffect, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { API_URL } from "src/data/Api";
import { BasicFormProps } from "src/data/props";
import { Log } from "src/service/log.service";
import { getApi } from "src/util/apiCalls";
import { postDataDestinationsAPI, postFileDestinationsAPI } from "./api/ImportAPI";
import { ImportConnectionTest } from "./importConnectionTest";
import { ImportDeviceTable } from "./importDeviceTable";
import { ImportTypeCard } from "./ImportTypeCard";

interface Props {
    isModalOpen: boolean;
    setIsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export const ImportForm: FC<Props> = (props) => {

    const { isModalOpen, setIsModalOpen } = props;

    const [isFetched, setIsFetched] = useState<boolean>(false);
    const [importResult, setImportResult] = useState<ImportResult>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [storVendors, setStorVendors] = useState<VendorWithModelsDTO[]>([]);

    const [form] = Form.useForm();

    //lpar_watch
    const [lparChecked, setLparChecked] = useState(false);
    const lpar_address = Form.useWatch("lpar_address", form);
    const lpar_filename = Form.useWatch("lpar_file", form);
    const lpar_username = Form.useWatch("lpar_username", form);
    const lpar_password = Form.useWatch("lpar_password", form);
    const lpar_passphrase = Form.useWatch("lpar_passphrase", form);
    const [lpar_upload_file, setLparUploadFile] = useState<UploadFile>(null);
    const [stor_upload_file, setStorUploadFile] = useState<UploadFile>(null);

    //stor watch
    const [storChecked, setStorChecked] = useState(false);
    const stor_address = Form.useWatch("stor_address", form);
    const stor_filename = Form.useWatch("stor_file", form);
    const stor_username = Form.useWatch("stor_username", form);
    const stor_password = Form.useWatch("stor_password", form);
    const stor_passphrase = Form.useWatch("stor_passphrase", form);

    useEffect(() => {
        const aborter = new AbortController();
        getApi<VendorsWithModelsResponseDTO>(API_URL.VENDORS, aborter.signal, { params: { include_models: true } }).then(response => {
            setStorVendors(response.data.data.filter(v => v.models.some(m => m.class === ClassKey.STORAGE || m.class === ClassKey.SAN)));
        }, reason => Log.error('Failed to load vendors!', reason));
        return () => aborter.abort();
    }, []);

    interface FieldData {
        name: string | number | (string | number)[];
        value?: unknown;
        touched?: boolean;
        validating?: boolean;
        errors?: string[];
    }

    const fields: FieldData[] = [
        { name: "lpar_address" },
        { name: "lpar_file" },
        { name: "lpar_upload_file" },
        { name: "lpar_username" },
        { name: "lpar_password" },
        { name: "lpar_passphrase" },
        { name: "stor_address" },
        { name: "stor_file" },
        { name: "stor_upload_file" },
        { name: "stor_username" },
        { name: "stor_password" },
        { name: "stor_passphrase" },
    ];

    const handleFetchedModalClose = () => {
        setIsFetched(false);
        setIsModalOpen(false);
        setImportResult(null);
        form.resetFields();
        setLparChecked(false);
        setStorChecked(false);
    };

    const handleUpload = async () => {
        if (!lpar_upload_file && !stor_upload_file) {
            console.log("No file to upload");
            return;
        }
        setIsLoading(true);

        const formData = new FormData();
        if (lpar_upload_file) {
            formData.append("lpar_upload_file", lpar_upload_file as RcFile);
            formData.append("lpar_passphrase", lpar_passphrase);
        }
        if (stor_upload_file) {
            formData.append("stor_upload_file", stor_upload_file as RcFile);
            formData.append("stor_passphrase", stor_passphrase);
        }

        try {
            const response = await postFileDestinationsAPI(formData);
            return response.data.data;
        } catch (error) {
            const { data } = error.response;
            if (data.statusCode === 406) {
                const type = data.error.split(" ").pop();
                if (type === IMPORT_TYPE.LPAR) {
                    form.setFields([
                        { name: "lpar_passphrase", errors: ["Wrong passphrase"] }
                    ]);
                    return error;
                } else {
                    form.setFields([
                        { name: "stor_passphrase", errors: ["Wrong passphrase"] }
                    ]);
                    return error;
                }
            }

            else {
                Log.error("Failed to upload configuration", error);
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubmit = async () => {

        form.setFields([{ name: "stor_address", errors: [] }]);
        form.setFields([{ name: "lpar_address", errors: [] }]);

        let lparAuth: ImportAuth = null;
        let storAuth: ImportAuth = null;

        if (lpar_address && lpar_filename) {
            lparAuth = {
                username: lpar_username,
                password: lpar_password,
                passphrase: lpar_passphrase,
                url: lpar_address,
                type: IMPORT_TYPE.LPAR,
                fileName: lpar_filename
            };
        }

        if (stor_address && stor_filename) {
            storAuth = {
                username: stor_username,
                password: stor_password,
                passphrase: stor_passphrase,
                url: stor_address,
                type: IMPORT_TYPE.STOR,
                fileName: stor_filename
            };
        }

        const importData: LparStorImportAuth = {
            lparAuth: lpar_upload_file ? null : lparAuth,
            storAuth: stor_upload_file ? null : storAuth
        };

        const uploadFileImports = await handleUpload();
        if (uploadFileImports instanceof Error) {
            return;
        }
        try {
            setIsLoading(true);
            const { data } = await postDataDestinationsAPI(importData);

            if (data.statusCode === 200) {
                if (uploadFileImports) {
                    const importData: ImportResult = {
                        insertedDevices: [...uploadFileImports.insertedDevices, ...data.data.insertedDevices],
                        unsupportedDevices: [...uploadFileImports.unsupportedDevices, ...data.data.unsupportedDevices],
                        alreadyExistingConfiguration: [...uploadFileImports.alreadyExistingConfiguration, ...data.data.alreadyExistingConfiguration]
                    };
                    setImportResult(importData);
                } else {
                    setImportResult(data.data);
                }
                setIsFetched(true);
            }

        } catch (error) {
            const { data } = error.response;
            //using tea pot status code because of Auth.tsx interceptor for 401 status
            if (data.statusCode === 418) {

                const type = data.error.split(" ").pop();
                if (type === IMPORT_TYPE.LPAR) {
                    form.setFields([
                        { name: "lpar_username", errors: ["Wrong username or password"] },
                        { name: "lpar_password", errors: ["Wrong username or password"] }
                    ]);
                    return;
                } else {
                    form.setFields([
                        { name: "stor_username", errors: ["Wrong username or password"] },
                        { name: "stor_password", errors: ["Wrong username or password"] }
                    ]);
                    return;
                }

            }

            if (data.statusCode === 406) {
                const type = data.error.split(" ").pop();
                if (type === IMPORT_TYPE.LPAR) {
                    form.setFields([
                        { name: "lpar_passphrase", errors: ["Wrong passphrase"] }
                    ]);
                    return;
                } else {
                    form.setFields([
                        { name: "stor_passphrase", errors: ["Wrong passphrase"] }
                    ]);
                    return;
                }
            }

            if (data.statusCode === 400) {
                const errMsg = "Invalid IP Address";
                if (data.error.includes(errMsg)) {
                    const type = data.error.split(" ").pop();
                    if (type === IMPORT_TYPE.LPAR) {
                        form.setFields([{ name: "lpar_address", errors: [errMsg] }]);
                    } else {
                        form.setFields([{ name: "stor_address", errors: [errMsg] }]);
                    }
                    return;
                } else if (data.error.includes("Bad session key")) {
                    const type = data.error.split(" ").pop();
                    if (type === IMPORT_TYPE.LPAR) {
                        form.setFields([{ name: "lpar_passphrase", errors: ["Wrong passphrase"] }]);
                    } else {
                        form.setFields([{ name: "stor_passphrase", errors: ["Wrong passphrase"] }]);
                    }
                    return;
                } else {
                    const type = data.error.split(" ").pop();
                    if (type === IMPORT_TYPE.LPAR) {
                        form.setFields([{ name: "lpar_address", errors: [errMsg] }]);
                    } else {
                        form.setFields([{ name: "stor_address", errors: [errMsg] }]);
                    }
                }

            }

            if (data.statusCode === 408) {
                const errMsg = "Invalid URL";
                const type = data.error.split(" ").pop();
                if (type === IMPORT_TYPE.LPAR) {
                    form.setFields([{ name: "lpar_address", errors: [errMsg] }]);
                } else {
                    form.setFields([{ name: "stor_address", errors: [errMsg] }]);
                }
                return;
            }


            if (data.statusCode === 404) {
                const errMsg = data.error.split(" ");
                const type = errMsg.pop();
                if (type === IMPORT_TYPE.LPAR) {
                    form.setFields([{ name: "lpar_address", errors: [errMsg.join(" ")] }]);
                } else {
                    form.setFields([{ name: "stor_address", errors: [errMsg.join(" ")] }]);
                }
                return;
            }

            Log.error("Failed to import devices", data.error);
        } finally {
            setIsLoading(false);
        }
    };

    if (isFetched) {
        return (
            <XmModal
                title="Import Lpar and Stor Devices"
                open={isModalOpen}
                destroyOnHidden={true}
                closable={false} mask={XmModal.MASK_NOT_CLOSABLE}
                cancelButtonProps={{ style: { display: 'none' } }}
                okText={'Close'}
                onOk={handleFetchedModalClose}
                width={"70em"}
            >
                <Tabs
                    className='xm-app-cfg'
                    items={[
                        {
                            key: 'imported',
                            label: `Imported Devices ${importResult ? `(${importResult.insertedDevices.length})` : ""}`,
                            children: <ImportConnectionTest vendors={storVendors} devices={importResult ? importResult.insertedDevices : []} />,
                        },
                        {
                            key: 'unsupported',
                            label: `Unsupported Devices ${importResult ? `(${importResult.unsupportedDevices.length})` : ""}`,
                            children: <ImportDeviceTable vendors={storVendors} devices={importResult ? importResult.unsupportedDevices : []}></ImportDeviceTable>,
                        },
                        {
                            key: 'existing',
                            label: `Already Imported Devices ${importResult ? `(${importResult.alreadyExistingConfiguration.length})` : ""}`,
                            children: <ImportDeviceTable vendors={storVendors} devices={importResult ? importResult.alreadyExistingConfiguration : []}></ImportDeviceTable>,
                        }
                    ]}
                />
            </XmModal>
        );
    }

    return (
        <XmModal
            title="Import LPAR2RRD and STOR2RRD Devices"
            open={isModalOpen}
            onCancel={() => {
                setIsModalOpen(false);
                form.resetFields();
            }}
            onOk={async () => {
                try {
                    await form.validateFields();
                    await handleSubmit();
                } catch (error) {
                    setIsLoading(false);
                    console.error(error);
                }
            }}
        >
            <Form
                form={form}
                name={"importForm"}
                {...BasicFormProps}
                labelCol={{ span: 8 }}
                fields={fields}
            >
                <ImportTypeCard
                    title="LPAR2RRD import"
                    type={IMPORT_TYPE.LPAR}
                    isChecked={lparChecked}
                    setIsChecked={setLparChecked}
                    isGPGFile={!lpar_filename || lpar_filename?.includes(".gpg")}
                    setUploadFile={setLparUploadFile}
                />
                <ImportTypeCard
                    title="STOR2RRD import"
                    type={IMPORT_TYPE.STOR}
                    isChecked={storChecked}
                    setIsChecked={setStorChecked}
                    isGPGFile={!stor_filename || stor_filename?.includes(".gpg")}
                    setUploadFile={setStorUploadFile}
                />
            </Form>

            {isLoading ? <XmSpinner className="spinne" /> : null}
        </XmModal>
    );
};