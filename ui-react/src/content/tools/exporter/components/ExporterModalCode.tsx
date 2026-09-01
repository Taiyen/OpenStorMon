import { CopyOutlined } from "@ant-design/icons";
import { Button, Tooltip, Typography } from "antd";
import { CSSProperties } from "react";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
const { Paragraph } = Typography;

const localHost = location?.host;
// const axiosToken = axios?.defaults?.headers?.common['Authorization']
const preStyles: CSSProperties = {
  position: "relative",
  padding: "10px 40px 10px 14px",
  marginTop: 0,
};

export const ExporterModalCode = (export_id: string, label: string) => {
  const curlText = `curl --location -i https://${localHost}${API_URL.EXPORTER}/${export_id} --header "Authorization: {TOKEN}"`;
  const apiText = `const axios = require('axios');

  let config = {
    method: 'get',
    maxBodyLength: Infinity,
    url: 'https://${localHost}${API_URL.EXPORTER}/${export_id}',
    headers: {
      'Authorization': {TOKEN}
    },
  };

  axios.request(config)
  .then((response) => {
    console.log(JSON.stringify(response.data));
  })
  .catch((error) => {
    console.error(error);
  });
  `;

  const copyCodeToClipboard = (codeString: string, type: string) => {
    const textarea = document.createElement("textarea");
    textarea.value = codeString;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
    if (codeString?.length) {
      Log.success("Copied " + type + " code");
    } else {
      Log.warn("Not copied the Code!");
    }
  };

  GLOB.app.modal.info({
    title: `Client Code for ${label}`,
    content: (
      <>
        <Paragraph>
          <span>Curl:</span>
          <pre style={preStyles}>
            {curlText}
            <Tooltip title='Copy to Clipboard'>
              <Button
                icon={<CopyOutlined />}
                style={{
                  position: "absolute",
                  right: "10px",
                  top: "10px",
                  zIndex: "1000",
                }}
                onClick={() => copyCodeToClipboard(curlText, "Curl")}
              ></Button>
            </Tooltip>
          </pre>
        </Paragraph>
        <Paragraph>
          <span>JS Axios:</span>
          <pre style={preStyles}>
            <code>{apiText}</code>
            <Tooltip title='Copy to Clipboard'>
              <Button
                icon={<CopyOutlined />}
                style={{
                  position: "absolute",
                  right: "10px",
                  top: "10px",
                  zIndex: "1000",
                }}
                onClick={() => copyCodeToClipboard(apiText, "JS")}
              ></Button>
            </Tooltip>
          </pre>
        </Paragraph>
      </>
    ),
    width: 1000,
    okText: "Close",
    closable: true,
  });
};
