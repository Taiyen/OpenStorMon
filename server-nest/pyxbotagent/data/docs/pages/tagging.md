---
title: Tags
source: https://xormon.com/tagging.php
fetched: 2026-10-31
category: Features
---

# Tags

Tags and Tag Categories

You can assign a custom tag to any item in XorMon.
This way it is possible to mark items that logically belong together.
For example by use, location, project, department, etc.

You can use either individual tags or tags grouped by category.

- **Simple Tags:**
  - "production"
  - "development"

- **Tags with Categories:**
  - "datacenter:us"
  - "datacenter:eu"
  - "project:abc"
  - "project:xyz"

Tags can be used to select items in other XorMon tools such as Custom Groups, Reporter, Exporter or Alerting.

In the next release, we plan to add tag support to the public API as well.

### Creating Tags

#### Create an individual Tag

- Navigate to Setting - Tags
- Click "New Tag"
- Enter the Tag label
- Click "Create Tag"

The new tag is now listed in the table

|  |  |  |
| --- | --- | --- |
| Settings - Tags | New Tag | Tag List |

#### Assign Tags to items

- Click the "Edit" icon
- Click "Add Items"
- Select items to add
- Click "Add"

|  |  |
| --- | --- |
| Add Items | Item Selection |

#### Create a Category

- Navigate to Setting - Tags
- Switch to Categories
- Click "New Category"
- Enter the Category name
- Click "Create Category"
- Expand the new Category
- Create Tags and assign Items
  The procedure for adding Tags in Categories is the same as the procedure for adding individual tags.

|  |  |  |
| --- | --- | --- |
| Categories | Create Category | View Category |

### Using Tags

Tags can be used to select items in other XorMon tools such as Custom Groups, Reporter, Exporter or Alerting.

#### Example

Create alerting group for items:

- Storage Volumes used for VMware datastoress
- Marked as Production
- Located in EU datacenter

Available Tags:

- **production:** marking all production devices
- **datacenter:eu** marking all devices located in the EU datacenter
- **ds-volumes:** marking all storage volumes used for VMware datastores

The procedure:

- Create a new Alert group
- Select Storage / Volume
- Filter by parents:
  - Select AND logical operator
  - Switch to Tags
  - Add Tag: datacenter:eu
  - Add Tag: production
- Select Items
  - Switch to Tags
  - Add Tag: ds-volumes
- View your selection in previews
- Click "Add"

|  |
| --- |
| Select Items with Tags |

#### Video: How to use Tags

[Video: How to use Tags feature](https://www.youtube.com/watch?v=VKYGhNQ3Zys)
