import { Tag } from "antd";
import { createRef, useLayoutEffect, useRef, useState } from "react";
import { GLOB } from "src/util/Glob";
import { TableTooltip } from "../table/XmTable";
import './TagList.less';

const refsInitHolder = (tags: string[]) => {
  const holder = {
    container: createRef<HTMLDivElement>(),
  };

  tags.forEach(tag => holder[tag] = createRef<HTMLElement>());
  return holder;
};

const XmTagList = ({ tags: tagsProp = [] }: { tags: string[]; }) => {
  const defaultRestTag = `+${tagsProp.length} ...`;
  const restTag = useRef({ tagText: defaultRestTag, omitted: '' }); // init set of tagText to max length to ensure enough space if needed
  const tagsWithRestTag = [...tagsProp, restTag.current.tagText];
  const refs = useRef(refsInitHolder(tagsWithRestTag));
  const [tags, setTags] = useState(tagsWithRestTag);

  useLayoutEffect(() => {
    const availableWidth = refs.current.container.current.clientWidth;
    const { width: restTagWidth } = refs.current[tags[tags.length - 1]].current.getBoundingClientRect();
    const onlyPropTags = tags.slice(0, tags.length - 1).sort((a, b) => GLOB.naturalSort(a, b));
    const renderTags = [];
    let takenSpace = 0;
    while (onlyPropTags.length) {
      const tag = onlyPropTags.shift();
      const { width: tagWidth } = refs.current[tag].current.getBoundingClientRect();

      if (!onlyPropTags.length) { // last tag
        if (takenSpace + tagWidth <= availableWidth) {// enough space
          renderTags.push(tag);
        } else { // not enough space
          renderTags.push(`+${onlyPropTags.length + 1} ...`);
          restTag.current = { tagText: `+${onlyPropTags.length + 1} ...`, omitted: [tag, ...onlyPropTags].join(', ') }
        }

        break;
      }

      if (takenSpace + restTagWidth + tagWidth <= availableWidth) { // enough space
        takenSpace += tagWidth;
        renderTags.push(tag);
      } else { // not enough space
        renderTags.push(`+${onlyPropTags.length + 1} ...`);
        restTag.current = { tagText: `+${onlyPropTags.length + 1} ...`, omitted: [tag, ...onlyPropTags].join(', ') }

        break;
      }
    }

    setTags(renderTags);
  }, []);

  return (
    <div className='xm-tags-list' >
      <div className='xm-tags-list-container' ref={refs.current.container}>
        {tags.map(tag => {
          // init measure render
          if (tags.length == tagsProp.length + 1 && tags[tags.length - 1] == defaultRestTag) {
            return (
              <Tag key={tag} ref={refs.current[tag]}
                style={{ visibility: 'hidden', position: 'absolute' }}
              >
                {tag}
              </Tag>
            );
          }

          if (tag === restTag.current.tagText) {
            return (
              <TableTooltip title={restTag.current.omitted}>
                <Tag key={tag} ref={refs.current[tag]}>{tag}</Tag>
              </TableTooltip>
            );
          }

          return <Tag key={tag} ref={refs.current[tag]}>{tag}</Tag>;
        })}
      </div>
    </div>
  );
};

export default XmTagList;