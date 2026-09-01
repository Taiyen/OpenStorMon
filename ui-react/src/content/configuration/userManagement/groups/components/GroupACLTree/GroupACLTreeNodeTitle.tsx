import { ReactElement, memo, useMemo } from 'react';

interface GroupACLTreeNodeTitleProps {
  readonly nodeKey: string;
  readonly searchValue: string;
  readonly title: string;
}

const GroupACLTreeNodeTitle = ({ nodeKey, searchValue, title }: GroupACLTreeNodeTitleProps): ReactElement => {
  const normalizedSearchValue: string = searchValue.trim().toLowerCase();
  const highlightedTitle: ReactElement | string = useMemo(() => {
    if (!normalizedSearchValue) {
      return title;
    }
    const lowerTitle: string = title.toLowerCase();
    const matchIndex: number = lowerTitle.indexOf(normalizedSearchValue);
    if (matchIndex === -1) {
      return title;
    }
    const beforeMatch: string = title.slice(0, matchIndex);
    const matchedValue: string = title.slice(matchIndex, matchIndex + normalizedSearchValue.length);
    const afterMatch: string = title.slice(matchIndex + normalizedSearchValue.length);
    return <>
      {beforeMatch}
      <span className="xm-acl-tree-node-title-highlight">{matchedValue}</span>
      {afterMatch}
    </>;
  }, [normalizedSearchValue, title]);
  return <span className="xm-acl-tree-node-title" data-testid="acl-node-title" data-tree-node-key={nodeKey}>
    {highlightedTitle}
  </span>;
};

export default memo(GroupACLTreeNodeTitle);
