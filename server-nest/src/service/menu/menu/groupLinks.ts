import { MenuItem, MenuLink } from '@dto/menuResponse.dto';

/**
 * Page link as reached through a server group: `&group_id=` appended when missing.
 * Folder links and links already carrying the marker are returned unchanged.
 * The client keys tree nodes by url, so the grouped copy of an item must not share the direct copy's url.
 * @param url menu item url
 * @param groupId server group the item is listed under
 * @returns url unique to the group context
 */
export function withGroupId(url: string, groupId: string): string {
  if (!url?.startsWith(MenuLink.API_URL_PAGE) || /[?&]group_id=/.test(url)) return url;
  return url + (url.includes('?') ? '&' : '?') + 'group_id=' + groupId;
}

/**
 * Applies {@link withGroupId} to a folder listing and its nested children.
 * @param items menu items returned for a group context, mutated in place
 * @param groupId server group the listing belongs to
 * @returns the same items
 */
export function markGroupLinks(items: MenuItem[], groupId: string): MenuItem[] {
  for (const item of items) {
    item.url = withGroupId(item.url, groupId);
    if (item.children?.length) markGroupLinks(item.children, groupId);
  }
  return items;
}
