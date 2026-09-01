import { CaretDownOutlined, CaretUpOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Input, Popover, Space } from "antd";
import { useState } from "react";

export type SortOrder = "asc" | "desc" | null;

export interface SearchFilter {
  term: string;
  isRegex: boolean;
  isCaseSensitive: boolean;
}

export const EMPTY_SEARCH_FILTER: SearchFilter = {
  term: "",
  isRegex: false,
  isCaseSensitive: false
};

interface SidebarHeaderProps {
  title?: string;
  search: SearchFilter;
  onSearchChange: (filter: SearchFilter) => void;
  sortOrder: SortOrder;
  onSortToggle: () => void;
  width: number;
}

/**
 * Sidebar column header mimicking the table column controls:
 * a title, 3-state sort arrows and a search magnifier that opens the same
 * filter popover (Search data + Aa / .* toggles + Reset / Search) used by tables.
 */
const SidebarHeader = ({ title = "Name", search, onSearchChange, sortOrder, onSortToggle, width }: SidebarHeaderProps) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(search.term);
  const [isRegex, setIsRegex] = useState(search.isRegex);
  const [isCaseSensitive, setIsCaseSensitive] = useState(search.isCaseSensitive);

  // Aa and .* are mutually exclusive, like the table filter.
  const toggleRegex = () => setIsRegex(prev => {
    if (!prev) setIsCaseSensitive(false);
    return !prev;
  });
  const toggleCaseSensitive = () => setIsCaseSensitive(prev => {
    if (!prev) setIsRegex(false);
    return !prev;
  });

  const handleOpenChange = (next: boolean) => {
    // Sync the draft with the applied filter every time the popover opens.
    if (next) {
      setDraft(search.term);
      setIsRegex(search.isRegex);
      setIsCaseSensitive(search.isCaseSensitive);
    }
    setOpen(next);
  };

  const apply = () => {
    onSearchChange({ term: draft, isRegex, isCaseSensitive });
    setOpen(false);
  };

  const reset = () => {
    setDraft("");
    setIsRegex(false);
    setIsCaseSensitive(false);
    onSearchChange(EMPTY_SEARCH_FILTER);
    setOpen(false);
  };

  const filterContent = (
    <div className="state-timeline-filter">
      <Input
        className="xm-filter"
        placeholder="Search data"
        value={draft}
        autoFocus
        onChange={e => setDraft(e.target.value)}
        onPressEnter={apply}
        style={{ width: 188, marginBottom: 8 }}
        suffix={
          <div className="xm-suffix-string">
            <Button type="text" onClick={toggleCaseSensitive} className={`btn ${isCaseSensitive ? "active" : ""}`}>Aa</Button>
            <Button type="text" onClick={toggleRegex} className={`btn ${isRegex ? "active" : ""}`}>.*</Button>
          </div>
        }
      />
      <br />
      <Space>
        <Button onClick={reset} size="small" style={{ width: 90 }}>
          Reset
        </Button>
        <Button type="primary" icon={<SearchOutlined />} size="small" style={{ width: 90 }} onClick={apply}>
          Search
        </Button>
      </Space>
    </div>
  );

  return (
    <div className="state-timeline-sidebar-header" style={{ width }}>
      <span className="sorter-trigger" onClick={onSortToggle}>
        <span className="title">{title}</span>
        <span className="sorter">
          <CaretUpOutlined className={sortOrder === "asc" ? "active" : ""} />
          <CaretDownOutlined className={sortOrder === "desc" ? "active" : ""} />
        </span>
      </span>
      <Popover
        trigger="click"
        open={open}
        onOpenChange={handleOpenChange}
        placement="bottom"
        rootClassName="state-timeline-filter-popover"
        content={filterContent}
      >
        <div className="search-icon">
          <SearchOutlined className={`${search.term ? "active" : ""}`} />
        </div>
      </Popover>
    </div>
  );
};

export default SidebarHeader;
