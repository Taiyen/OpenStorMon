import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { StartEnd, StateTimelineBox, StateTimelineData, StateTimelineMetadata } from "@dto/pageResponse.dto";
import StateTimeline from "@parts/stateTimeline/StateTimeline";
import { AxiosError, AxiosResponse } from "axios";
import { Range } from "dnd-timeline";
import { FC, useEffect, useState } from "react";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { postApi } from "../../util/apiCalls";
import "./components/StateTimeline.less";

interface Props {
  box: StateTimelineBox;
}

function extractFromResponse(response: AxiosResponse<BasicResponseDTO>) {
  let data: StateTimelineData<number> = undefined;
  let range: Range = undefined;
  let metadata: StateTimelineMetadata<string | number> = undefined;

  //console.log('[StateTimelinePart] Response received:', resp.data);

  // Extract StateTimelineBox from Page response
  // Response structure: { data: { tabs: [{ content: [StateTimelineBox, ...] }] } }
  if (response.data?.data?.tabs) {
    //console.log('[StateTimelinePart] Found tabs:', resp.data.data.tabs.length);
    // Find StateTimelineBox in tabs - iterate through all tabs and their content
    for (const tab of response.data.data.tabs) {
      //console.log('[StateTimelinePart] Checking tab:', tab.title, 'content items:', tab.content?.length);
      if (tab.content) {
        const stateTimelineBox = tab.content.find((box: any) => box.type === 'StateTimelineBox');
        if (stateTimelineBox?.data) {
          // console.log('[StateTimelinePart] Found StateTimelineBox, data keys:', Object.keys(stateTimelineBox.data));
          data = stateTimelineBox.data;
          if (stateTimelineBox?.range) {
            range = stateTimelineBox.range;
          }
          if (stateTimelineBox?.metadata) {
            metadata = stateTimelineBox.metadata;
          }
          break;
        }
      }
    }
  } else if (response.data?.data?.type === 'StateTimelineBox') {
    data = response.data.data.data;
    if (response.data.data.range) {
      range = response.data.data.range;
    }
    if (response.data.data.metadata) {
      metadata = response.data.data.metadata;
    }
  } else {
    console.warn('[StateTimelinePart] No tabs found in response');
  }

  return {
    data,
    range,
    metadata
  };
}

const StateTimelinePart: FC<Props> = ({ box }) => {
  const [isLoadingRangeDate, setIsLoadingRangeDate] = useState(false);
  const { data: boxData, options, label, range: boxRange, contentRequest } = box;

  // Default range for the lazy-shell case (no range from backend yet) — rolling
  // last 2 days, matching the InitialZoom.LastTwoDays initial zoom.
  const computeDefaultRange = () => {
    const now = Date.now();
    return { start: now - 48 * 60 * 60 * 1000, end: now };
  };

  const [data, setData] = useState(boxData);
  const [range, setRange] = useState<Range>(boxRange ?? computeDefaultRange());
  const [metadata, setMetadata] = useState(box.metadata);

  // Lazy load: if backend sent an empty shell with a contentRequest, fire it
  // immediately with the last 2 days so the user sees data on first paint.
  useEffect(() => {
    const isEmpty = !boxData || Object.keys(boxData).length === 0;
    if (!isEmpty || !contentRequest?.url) return;
    const { start, end } = computeDefaultRange();
    void fetchData(Math.floor(start / 1000), Math.floor(end / 1000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // stateConfig is provided by backend in metadata - no magic constants needed
  const { stateConfig } = metadata;

  const fetchData = async (start: number, end: number) => {
    if (!contentRequest?.url) {
      console.warn('[StateTimelinePart] No contentRequest URL provided for StateTimeline refresh');
      return;
    }

    setIsLoadingRangeDate(true);

    try {
      // Call POST endpoint with start, end and timezone parameters
      // Backend returns PageResponseDTO with Page containing tabs array
      // Use timezone from contentRequest.body (set by backend) or fall back to user's timezone
      const timezone = contentRequest.body?.timezone || GLOB.userInfo?.timezone || 'Etc/UTC';

      const requestBody: StartEnd = {
        ...contentRequest.body,
        start,
        end,
        timezone // Send user's timezone to backend for proper data filtering
      };

      const resp = await postApi<StateTimelineBox, StartEnd>(contentRequest.url, requestBody);
      const { data: extractedData, range: extractedRange, metadata: extractedMetadata } = extractFromResponse(resp);
      if (extractedData) setData(extractedData);
      if (extractedRange) setRange(extractedRange);
      if (extractedMetadata) setMetadata(extractedMetadata);

    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error('[StateTimelinePart] Error:', error);
      Log.error(axiosError.response?.data?.message || 'Failed to get state timeline data!', axiosError);
    } finally {
      setIsLoadingRangeDate(false);
    }
  };

  return (
    <div className="state-timeline-wrapper" style={{ position: "relative" }}>
      {label && <h3>{label}</h3>}
      <StateTimeline
        data={data}
        stateConfig={stateConfig}
        metadata={metadata}
        onDateChange={fetchData}
        range={range}
        isLoading={isLoadingRangeDate}
        options={options}
      />
    </div>
  );
};

export default StateTimelinePart;
