import { Typography } from "antd";
import { FC } from "react";
import { RxCross2 } from "react-icons/rx";

interface Props {
  title: string;
  path: string;
  removeFavorite: (url: string, label: string) => void;
}

const MenuFavorite: FC<Props> = ({ title, path, removeFavorite }: Props) => {

  return (
    <div className="xm-menu-favorite">
      <Typography.Link href={path}>{title}</Typography.Link>
      <div className="xm-menu-favorite-delete" onClick={() => removeFavorite(path, title)}>
        <RxCross2 />
      </div>
    </div>
  );
};

export default MenuFavorite;