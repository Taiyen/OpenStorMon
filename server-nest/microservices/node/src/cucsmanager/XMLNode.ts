function escapeXmlText(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeXmlAttrDoubleQuoted(s) {
  return escapeXmlText(String(s))
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export class XMLNode {
  private tag;
  private parameters;
  private children;

  constructor(tag, parameters?, children?) {
    this.tag = tag;
    this.parameters = parameters;
    this.children = children;

    if (this.children === undefined) {
      this.children = [];
    }

    if (this.parameters === undefined) {
      this.parameters = {};
    }
  }

  param(key, val?) {
    if (val === undefined) {
      return this.getParam(key);
    }
    this.parameters[key] = val;
    return this;
  }

  getParam(key) {
    return this.parameters[key];
  }

  getTag() {
    return this.tag;
  }

  child(ch) {
    this.children.push(ch);
    return this;
  }

  getChild(index) {
    return this.children[index];
  }

  getChildren(tag?) {
    if (tag === undefined) {
      return this.children;
    }
    return this.children.filter(child => (child.tag === tag));
  }

  stringify() {
    const contents = [];
    contents.push(`<${this.tag}`);
    const params = Object.entries(this.parameters);
    if (params.length > 0) {
      for (const [ key, val ] of params) {
        const v = escapeXmlAttrDoubleQuoted(val);
        contents.push(` ${key}="${v}"`);
      }
    }
    if (this.children.length > 0) {
      contents.push(">");
      for (const child of this.children) {
        if (typeof child === "string") {
          contents.push(child);
          continue;
        }
        contents.push(child.stringify());
      }
      contents.push(`</${this.tag}>`);
    } else {
      contents.push("/>");
    }
    return contents.join("");
  }

  json() {
    const ret = {
      ...this.parameters
    };

    for (const child of this.children) {
      const tag = child.getTag();
      const json = child.json()[tag];

      if (ret[tag] === undefined) {
        ret[tag] = json;
        continue;
      }

      if (!Array.isArray(ret[tag])) {
        ret[tag] = [ret[tag]];
      }

      ret[tag].push(json);
    }

    return {
      [this.tag]: {
        ...ret,
      },
    };
  }

  static parse(str) {
    return XMLNode.parseGPT(str);
  }

  static parseGPT(str) {
    if (typeof str !== "string") {
      throw new Error("XMLNode.parse expects a string");
    }

    class Parser {
      s;
      i;
      n;

      constructor(input) {
        this.s = input;
        this.i = 0;
        this.n = input.length;
      }

      eof() { return this.i >= this.n; }
      peek() { return this.s[this.i]; }
      next() { return this.s[this.i++]; }

      error(msg) {
        const at = Math.min(this.i, this.n);
        const around = this.s.slice(Math.max(0, at - 20), Math.min(this.n, at + 20));
        throw new Error(`${msg} at index ${this.i}. Context: "${around}"`);
      }

      skipWhitespace() {
        while (!this.eof()) {
          const c = this.peek();
          if (c === " " || c === "\t" || c === "\n" || c === "\r") this.i++;
          else break;
        }
      }

      // ---------- XML decoding ----------
      decodeEntities(text) {
        // Handles the 5 predefined XML entities.
        // (Not supporting numeric entities here; add if you need them.)
        return text
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&");
      }

      // ---------- Token helpers ----------
      isNameStartChar(c) {
        // Allow letters, underscore, colon, and most common characters.
        // XML Names are more complex, but this covers typical XML.
        return /[A-Za-z_:]/.test(c);
      }

      isNameChar(c) {
        return /[A-Za-z0-9_:\-\.]/.test(c);
      }

      parseName() {
        if (this.eof()) this.error("Expected name, got EOF");
        const start = this.peek();
        if (!this.isNameStartChar(start)) this.error(`Invalid name start char: "${start}"`);
        let name = this.next();
        while (!this.eof() && this.isNameChar(this.peek())) name += this.next();
        return name;
      }

      // ---------- Comments / PI / CDATA ----------
      consumeCommentOrPI() {
        // Current position should be at '<'
        // Decide between comment <!-- ... --> or PI <? ... ?>
        if (this.s.startsWith("<!--", this.i)) {
          const end = this.s.indexOf("-->", this.i + 4);
          if (end === -1) this.error("Unterminated comment");
          this.i = end + 3;
          return true;
        }
        if (this.s.startsWith("<?", this.i)) {
          const end = this.s.indexOf("?>", this.i + 2);
          if (end === -1) this.error("Unterminated processing instruction");
          this.i = end + 2;
          return true;
        }
        return false;
      }

      parseCDATA() {
        // Current position should be at '<' and starts with '<![CDATA['
        if (!this.s.startsWith("<![CDATA[", this.i)) this.error("Expected CDATA");
        const start = this.i + "<![CDATA[".length;
        const end = this.s.indexOf("]]>", start);
        if (end === -1) this.error("Unterminated CDATA section");
        const raw = this.s.slice(start, end);
        this.i = end + 3;
        return raw; // CDATA does not require entity decoding usually; we keep raw
      }

      // ---------- Text ----------
      parseTextUntilTagStart() {
        const start = this.i;
        // Stop right before next '<'
        while (!this.eof()) {
          if (this.peek() === "<") break;
          this.i++;
        }
        const raw = this.s.slice(start, this.i);
        return this.decodeEntities(raw);
      }

      // ---------- Attributes ----------
      parseAttributes() {
        const attrs = {};
        while (true) {
          this.skipWhitespace();
          if (this.eof()) this.error("Unexpected EOF while parsing attributes");

          const c = this.peek();
          if (c === "/" || c === ">") break;

          const key = this.parseName();
          this.skipWhitespace();
          if (this.next() !== "=") this.error('Expected "=" after attribute name');

          this.skipWhitespace();
          const quote = this.next();
          if (quote !== '"' && quote !== "'") this.error("Expected quote for attribute value");

          const valStart = this.i;
          while (!this.eof() && this.peek() !== quote) this.i++;
          if (this.eof()) this.error("Unterminated attribute value");

          const rawVal = this.s.slice(valStart, this.i);
          this.i++; // consume closing quote

          attrs[key] = this.decodeEntities(rawVal);
        }
        return attrs;
      }

      // ---------- Core parsing ----------
      parseElement() {
        // <tag ...>...</tag> or <tag .../>
        this.skipWhitespace();
        if (this.next() !== "<") this.error('Expected "<" to start element');

        // Skip comments / PI if they appear here
        if (this.peek() === "!" || this.peek() === "?") {
          // We only expect real elements in parseElement; caller should skip these.
          this.error("Unexpected declaration inside element parsing");
        }

        // Parse tag name
        const tag = this.parseName();

        // Attributes
        const parameters = this.parseAttributes();

        // Decide between self-closing or content
        this.skipWhitespace();
        if (this.eof()) this.error("Unexpected EOF after start tag");

        if (this.s.startsWith("/>", this.i)) {
          this.i += 2;
          return new XMLNode(tag, parameters, []);
        }

        if (this.next() !== ">") this.error('Expected ">" after start tag');

        // Parse children until closing tag
        const children = [];
        while (true) {
          if (this.eof()) this.error(`Unexpected EOF while parsing children of <${tag}>`);

          this.skipWhitespace();

          // If next is a closing tag, we're done
          if (this.s.startsWith(`</${tag}`, this.i)) {
            // consume </tag>
            this.i += 2; // consume "</"
            const closeName = this.parseName();
            if (closeName !== tag) this.error(`Mismatched closing tag: got </${closeName}>, expected </${tag}>`);

            this.skipWhitespace();
            if (this.next() !== ">") this.error('Expected ">" at end of closing tag');
            break;
          }

          // If we see a '<', it might be child element, comment, PI, or CDATA
          if (this.peek() === "<") {
            if (this.consumeCommentOrPI()) continue;
            if (this.s.startsWith("<![CDATA[", this.i)) {
              const text = this.parseCDATA();
              if (text.length > 0) children.push(text);
              continue;
            }

            // Otherwise parse child element
            const child = this.parseElement();
            children.push(child);
            continue;
          }

          // Otherwise it's text
          const text = this.parseTextUntilTagStart();
          // Common behavior: drop pure-whitespace text nodes created by formatting
          // If you want to preserve them, remove this condition.
          if (text.trim().length > 0) children.push(text);
        }

        return new XMLNode(tag, parameters, children);
      }

      parseSingleRoot() {
        this.skipWhitespace();

        // Allow leading comments / PI before the root
        while (this.peek() === "<" && (this.consumeCommentOrPI())) {
          this.skipWhitespace();
        }

        const root = this.parseElement();

        this.skipWhitespace();

        // Allow trailing whitespace/comments/PIs
        while (this.peek() === "<" && (this.consumeCommentOrPI())) {
          this.skipWhitespace();
        }

        if (!this.eof()) {
          this.error("Expected only a single root element");
        }
        return root;
      }
    }

    const p = new Parser(str);
    return p.parseSingleRoot();
  }
}