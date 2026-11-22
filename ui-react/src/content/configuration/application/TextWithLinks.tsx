import { Typography } from "antd";
import { FC, Fragment } from "react";

const URL_PATTERN = /(https?:\/\/[^\s)]+)/g;

/** A sentence with its web addresses as links that open in a new tab. */
export const TextWithLinks: FC<{ text: string }> = ({ text }) => <>
  {text.split(URL_PATTERN).map((part, at) => at % 2 === 1
    ? <Typography.Link key={at} href={part} target="_blank" rel="noopener noreferrer">{part}</Typography.Link>
    : <Fragment key={at}>{part}</Fragment>)}
</>;
