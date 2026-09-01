import { InboxOutlined } from "@ant-design/icons";
import { Typography } from "antd";
import { CSSProperties, FC, ReactNode, useContext, useRef, useState } from "react";
import { Log } from "src/service/log.service";
import { ThemeUtil } from "src/util/ThemeUtil";
import { AliasesContext } from "../Aliases";

const { Title, Text } = Typography;


const AliasDragDrop: FC<{ children: ReactNode; }> = ({ children }) => {
  const { isLoadingImport, handleFileUpload } = useContext(AliasesContext);
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);
  const isDarkMode = ThemeUtil.isDarkMode();

  const overlayStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    zIndex: 100,
    border: `2px dashed ${isDarkMode ? '#777' : '#3c6c84'}`,
    borderRadius: 2,
    background: isDarkMode ? '#333' : '#fff',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  };
  const accentColor = isDarkMode ? '#8fb6c8' : '#3c6c84';

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current++;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current--;
    if (dragCounter.current === 0) setIsDragging(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current = 0;
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (!file || isLoadingImport) return;
    const isCSV = file.name.toLowerCase().endsWith('.csv');
    if (!isCSV) {
      Log.error(`${file.name} is not a CSV file`);
      return;
    }
    void handleFileUpload(file);
  };

  return (
    <div
      style={{ position: 'relative' }}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {children}
      {isDragging && <div style={overlayStyle}>
        <InboxOutlined style={{ fontSize: 24, color: accentColor }} />
        <Title level={5} style={{ color: accentColor, margin: '12px 0 4px' }}>
          Drop CSV file here to upload
        </Title>
        <Text type="secondary" style={{ margin: 0, color: isDarkMode ? '#d9d9d9' : undefined }}>
          Support for a single CSV file upload
        </Text>
      </div>}
    </div>
  );
};

export default AliasDragDrop;
