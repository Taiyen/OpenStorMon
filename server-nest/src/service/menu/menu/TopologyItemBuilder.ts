import {
  TopologyGroup,
  TopologyItem,
} from '../../../common/pageResponse.dto';

/**
 * Error thrown when TopologyItemBuilder validation fails
 */
export class TopologyItemValidationError extends Error {
  public readonly errors: string[];

  constructor(errors: string[]) {
    super(`TopologyItem validation failed: ${errors.join(', ')}`);
    this.name = 'TopologyItemValidationError';
    this.errors = errors;
  }
}

/**
 * Builder for creating TopologyItem objects with fluent API and validation
 *
 * Handles creation of complex nested topology items with children, groups,
 * automatic validation, and convenient defaults.
 *
 * @example
 * const server = new TopologyItemBuilder('Server 1', 'srv1')
 *   .withWwn('srv1-wwn')
 *   .withUrl('/server/1')
 *   .addChild(
 *     new TopologyItemBuilder('Interface 1', 'srv1-if1', true) // isLeaf = true
 *       .withWwn('if1-wwn')
 *       .build()
 *   )
 *   .withChildrenLabel('Interface')
 *   .build();
 */
export class TopologyItemBuilder {
  private _isLeaf: boolean;
  private _label: string;
  private _id: string;
  private _wwn?: string;
  private _url?: string;
  private _childrenLabel?: string;
  private _children: TopologyItem[] = [];
  private _groups: TopologyGroup[] = [];
  private _emptyGroups: boolean = false;

  constructor(label: string, id: string, isLeaf: boolean = false) {
    this._isLeaf = isLeaf;
    this._label = label;
    this._id = id || this.generateId(label);
  }

  /**
   * Generate a simple ID from label if none provided
   */
  private generateId(label: string): string {
    return label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /**
  * Set the isLeaf flag
  */
  isLeaf(): this {
    this._isLeaf = true;
    return this;
  }

  /**
   * Set the display label
   */
  withLabel(label: string): this {
    this._label = label;
    return this;
  }

  /**
   * Set the unique identifier
   */
  withId(id: string): this {
    this._id = id;
    return this;
  }

  /**
   * Set the WWN (World Wide Name). Defaults to ID if not specified.
   */
  withWwn(wwn: string): this {
    this._wwn = wwn;
    return this;
  }

  /**
   * Set the URL for navigation
   */
  withUrl(url: string): this {
    this._url = url;
    return this;
  }

  /**
   * Set the label for children collection
   */
  withChildrenLabel(label: string): this {
    this._childrenLabel = label;
    return this;
  }

  /**
   * Add a single child item
   */
  addChild(child: TopologyItem | TopologyItemBuilder): this {
    const childItem = child instanceof TopologyItemBuilder ? child.build() : child;
    this._children.push(childItem);
    return this;
  }

  /**
   * Add multiple children at once
   */
  addChildren(children: Array<TopologyItem | TopologyItemBuilder>): this {
    children.forEach(child => this.addChild(child));
    return this;
  }

  /**
   * Set all children, replacing any existing ones
   */
  setChildren(children: Array<TopologyItem | TopologyItemBuilder>): this {
    this._children = [];
    return this.addChildren(children);
  }

  /**
   * Add a group to this item
   */
  addGroup(group: TopologyGroup): this {
    this._groups.push(group);
    return this;
  }

  /**
   * Add multiple groups at once
   */
  addGroups(groups: TopologyGroup[]): this {
    groups.forEach(group => this.addGroup(group));
    return this;
  }

  /**
   * Set all groups, replacing any existing ones
   */
  setGroups(groups: TopologyGroup[]): this {
    this._groups = [...groups];
    return this;
  }

  /**
   * Clear all groups from this item
   */
  setEmptyGroups(): this {
    this._emptyGroups = true;
    return this;
  }

  /**
   * Validate the current configuration
   */
  validate(strict: boolean = false): string[] {
    const errors: string[] = [];

    // Validate required fields
    if (!this._label) {
      errors.push('Label is required');
    }

    if (!this._id) {
      errors.push('ID is required');
    }

    if (!this._isLeaf && this._children === undefined) {
      errors.push('Non-leaf items must have children defined');
    }

    if (this._isLeaf && this._children?.length > 0) {
      errors.push('Leaf items cannot have children');
    }

    // Check for duplicate child IDs
    if (this._children.length > 0) {
      const childIds = this._children.map(child => child.id);
      const uniqueIds = new Set(childIds);

      if (childIds.length !== uniqueIds.size) {
        const duplicates = childIds.filter((id, index) => childIds.indexOf(id) !== index);
        errors.push(`Duplicate child IDs found: ${[...new Set(duplicates)].join(', ')}`);
      }
    }

    // Check for circular references (basic check - child ID same as parent ID)
    if (this._children.some(child => child.id === this._id)) {
      errors.push('Child cannot have the same ID as parent (potential circular reference)');
    }

    // Recursively validate children if in strict mode
    if (strict) {
      this._children.forEach((child, index) => {
        // Basic validation - ensure child has required properties
        if (!child.id) {
          errors.push(`Child at index ${index} is missing required ID`);
        }
        if (!child.label) {
          errors.push(`Child at index ${index} is missing required label`);
        }
      });
    }

    return errors;
  }

  /**
   * Build the final TopologyItem
   */
  build(strict: boolean = false): TopologyItem {
    const errors = this.validate(strict);

    if (strict && errors.length > 0) {
      throw new TopologyItemValidationError(errors);
    }

    if (!strict && errors.length > 0) {
      console.warn(`TopologyItemBuilder warnings for '${this._label}':`, errors);
    }

    // Handle duplicate child IDs in non-strict mode by deduplicating
    let finalChildren = this._children;
    if (!strict && this._children.length > 0) {
      const seen = new Set<string>();
      finalChildren = this._children.filter(child => {
        if (seen.has(child.id)) {
          console.warn(`Removing duplicate child ID '${child.id}' from item '${this._label}'`);
          return false;
        }
        seen.add(child.id);
        return true;
      });
    }

    const item: TopologyItem = {
      label: this._label,
      id: this._id,
      wwn: this._wwn
      // wwn: this._wwn // || this._id, // Default WWN to ID
      // wwn: this._wwn
      //   ? this._wwn
      //   : this._isLeaf
      //     ? this._id
      //     : undefined
    };

    // Add optional properties only if they exist
    if (this._url) {
      item.url = this._url;
    }

    if (this._childrenLabel) {
      item.childrenLabel = this._childrenLabel;
    }

    if (this._groups.length > 0 || this._emptyGroups) {
      item.groups = this._groups;
    }

    if (finalChildren.length > 0) {
      item.children = finalChildren;
    } else if (!this._isLeaf && item.groups === undefined) {
      item.children = [];
    }

    return item;
  }

  /**
   * Create a copy of this builder
   */
  clone(): TopologyItemBuilder {
    const clone = new TopologyItemBuilder(this._label, this._id, this._isLeaf);

    if (this._wwn) {
      clone.withWwn(this._wwn);
    }

    if (this._url) {
      clone.withUrl(this._url);
    }

    if (this._childrenLabel) {
      clone.withChildrenLabel(this._childrenLabel);
    }

    // Deep clone children and groups
    clone._children = JSON.parse(JSON.stringify(this._children));
    clone._groups = JSON.parse(JSON.stringify(this._groups));

    return clone;
  }

  /**
   * Get current configuration as plain object (for debugging)
   */
  toDebugObject(): any {
    return {
      label: this._label,
      id: this._id,
      wwn: this._wwn,
      url: this._url,
      childrenLabel: this._childrenLabel,
      childrenCount: this._children.length,
      groupsCount: this._groups.length
    };
  }

  /**
   * Reset builder to empty state but keep label and id
   */
  reset(): this {
    this._wwn = undefined;
    this._url = undefined;
    this._childrenLabel = undefined;
    this._children = [];
    this._groups = [];
    return this;
  }
}

/**
 * Factory function for creating TopologyItemBuilder instances
 */
export function createTopologyItemBuilder(label: string, id: string, isLeaf?: boolean): TopologyItemBuilder {
  return new TopologyItemBuilder(label, id, isLeaf);
}

/**
 * Utility function to convert existing TopologyItem to builder for modification
 * Note that the isLeaf flag is set to false by default; adjust as needed.
 */
export function fromTopologyItem(item: TopologyItem): TopologyItemBuilder {
  const builder = new TopologyItemBuilder(item.label, item.id);

  if (item.wwn) {
    builder.withWwn(item.wwn);
  }

  if (item.url) {
    builder.withUrl(item.url);
  }

  if (item.childrenLabel) {
    builder.withChildrenLabel(item.childrenLabel);
  }

  if (item.children) {
    builder.addChildren(item.children);
  }

  if (item.groups) {
    builder.addGroups(item.groups);
  }

  return builder;
}