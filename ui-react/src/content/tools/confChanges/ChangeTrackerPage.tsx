import { ConfigurationChange } from "@dto/configurationChanges.dto";
import { FC, Suspense, useRef, useState } from "react";
import { useParams } from "react-router";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import CfgFilter from "./CfgFilter/CfgFilters";
import cfgTrackerWrapper, { ComponentProps, SetRetentionModal, Tab } from "./CFGTracker";
import { CFGTrackerTable } from "./CFGTrackerTable";
import { ChangeTrackerSectionPath } from "./changeTrackerMenu";

/** All Change Tracker sections in one component, so switching sections keeps the wrapper's range and items. */
const ChangeTrackerSections: FC<ComponentProps> = ({ items, isLoading, onRangeChange, range }) => {
  // Slug is validated by RouteToolSections
  const section = '/' + useParams<'section'>().section as ChangeTrackerSectionPath;
  const [prevItems, setPrevItems] = useState<ConfigurationChange[]>();
  const menuData = useRef<Tab[]>([]);

  if (items !== prevItems && !isLoading) {
    setPrevItems(items);
    menuData.current = [
      { key: 'all', label: 'All', items },
      ...[...new Set(items.map(obj => obj.hw_type))].map(
        val => ({
          key: val,
          label: val,
          items: items.filter(item => item.hw_type == val)
        })
      )
    ];
  }

  return (
    <div className="xm-cfg-tracker">
      {section === '/changes' && (
        <XmTabsSticky
          defaultActiveKey='all'
          className='xm-cfg-tracker-subtabs'
          items={menuData.current.map(item => ({
            key: item.key,
            label: item.label,
            children:
              <CFGTrackerTable
                items={item.items}
                isLoading={isLoading}
                showTechnologyColumn={item.key == 'all'}
                exportLabel={item.key == 'all' ? 'all' : item.label}
                onRangeChange={onRangeChange}
                range={range}
              />
          }))}
        />
      )}
      {section === '/filters' && (
        <Suspense fallback={<XmSpinner />}>
          <CfgFilter />
        </Suspense>
      )}
      {section === '/options' && <SetRetentionModal />}
    </div>
  );
};

export default cfgTrackerWrapper(ChangeTrackerSections);
