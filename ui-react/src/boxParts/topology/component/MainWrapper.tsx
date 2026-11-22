import { Help as HelpDto } from "@dto/pageResponse.dto";
import { Empty } from "antd";
import { createContext, PropsWithChildren, useCallback, useRef } from "react";
import { BREADCRUMB_CLASS, XmBreadcrumb } from "src/component/breadcrumb/XmBreadcrumb";
import { XmHelp } from "src/component/help/XmHelp";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { useShallow } from "zustand/shallow";
import { useTopologyStore } from "../store/context";

export const HeaderInsetContext = createContext<() => number>(() => 0);

interface Props {
  help: HelpDto;
}

export const MainWrapper = ({ children, help }: PropsWithChildren<Props>) => {
  const root = useRef<HTMLDivElement>(null);
  const getHeaderInset = useCallback(() => {
    const breadcrumb = root.current?.querySelector<HTMLElement>(`.${BREADCRUMB_CLASS}`);
    // No gap added: the breadcrumb's own bottom margin already keeps the drawing off its text.
    return breadcrumb ? Math.ceil(breadcrumb.getBoundingClientRect().height) : 0;
  }, []);

  const { isError, getLayout, nodesNumber, isLoading, apiData } = useTopologyStore(useShallow(state => ({
    apiData: state.apiData,
    getLayout: state.getLayout,
    isError: state.isError,
    nodesNumber: state.snapshot.layoutData.nodes.length,
    isLoading: state.isLoading
  })));

  let msg = undefined;
  if (isError) {
    if (!apiData.groups.length || !apiData.connections.length)
      msg = "No data";
    else
      msg = "Something went wrong!";
  }

  return <div className='xm-topology-main' ref={root}>
    <Header help={help} />
    <HeaderInsetContext.Provider value={getHeaderInset}>
      {isLoading ? <XmSpinner /> :
        getLayout() ?
          nodesNumber ? children :
            <></> : <Empty description={msg} image={Empty.PRESENTED_IMAGE_SIMPLE} />
      }
    </HeaderInsetContext.Provider>
  </div>;
};

export const Header = ({ help }: { help: HelpDto; }) => <>
  <XmBreadcrumb key='xmBC' />
  <XmHelp href={help.url} title={help.text} style={{ position: 'absolute', right: 0, top: 0 }} />
</>;

export default MainWrapper;
