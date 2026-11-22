"""Base model and primitive field types shared by every agent contract; models mirror the JSON Schemas field by field."""

from __future__ import annotations

from typing import Annotated, Any, ClassVar, Final

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_serializer

from .product import product_words

# Contract names, one per shape a caller can tell apart; a change a reader of /1 cannot ignore bumps the number.
TOOLS_CONTRACT: Final = "agent.tools/1"
ASK_CONTRACT: Final = "agent.ask/1"
MESSAGE_CONTRACT: Final = "agent.message/1"
CALL_CONTEXT_CONTRACT: Final = "agent.call-context/1"
DATA_PAGE_CONTRACT: Final = "agent.data-page/1"


class XbotModel(BaseModel):
    """Strict, closed models: unknown fields are refused, nothing is coerced ("5" is not 5), assignments are checked.
    A dump uses the schema's field names (``class``, ``from``) and keeps required-but-null fields as null."""

    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
        validate_assignment=True,
    )

    #: Optional fields the schema does not allow to be null; a dump leaves them out while they hold None.
    omit_when_none: ClassVar[frozenset[str]] = frozenset()

    @model_serializer(mode="wrap")
    def _leave_out_absent(self, handler: Any) -> Any:
        data = handler(self)
        if self.omit_when_none and isinstance(data, dict):
            for key in self.omit_when_none:
                if key in data and data[key] is None:
                    del data[key]
        return data

    def to_json(self) -> dict[str, Any]:
        """The document as it travels: plain JSON types, schema field names."""
        return self.model_dump(mode="json")


_LOWER_HEX = frozenset("0123456789abcdef")


def _ascii_alnum(ch: str) -> bool:
    return ch.isascii() and ch.isalnum()


def check_key(value: str) -> str:
    """An NG class, platform or kind key: ASCII letters, digits, '_' and '-', at least one."""
    if not value or not all(_ascii_alnum(ch) or ch in "_-" for ch in value):
        raise ValueError(f"{value!r} is not a key (letters, digits, '_' or '-')")
    return value


def check_uuid(value: str) -> str:
    """A lowercase UUID in its 8-4-4-4-12 form."""
    ok = len(value) == 36 and all(
        (ch == "-") if i in (8, 13, 18, 23) else (ch in _LOWER_HEX) for i, ch in enumerate(value)
    )
    if not ok:
        raise ValueError(f"{value!r} is not a lowercase uuid")
    return value


def is_lower_hex(value: str, length: int) -> bool:
    return len(value) == length and all(ch in _LOWER_HEX for ch in value)


def check_sha256(value: str) -> str:
    if not is_lower_hex(value, 64):
        raise ValueError(f"{value!r} is not a sha256 hex digest")
    return value


def check_tool_name(value: str) -> str:
    """A tool name: a lowercase letter, then lowercase letters, digits or '_'."""
    ok = bool(value) and "a" <= value[0] <= "z" and all(("a" <= ch <= "z") or ch.isdigit() or ch == "_"
                                                         for ch in value)
    if not ok or not value.isascii():
        raise ValueError(f"{value!r} is not a tool name")
    return value


def check_mcp_context_id(value: str) -> str:
    if not (value.startswith("tc_") and is_lower_hex(value[3:], 32)):
        raise ValueError(f"{value!r} is not a tool context id (tc_ and 32 hex)")
    return value


def check_schema_version(value: str) -> str:
    """agent.<name>/<n>: the contract name in lowercase letters and dashes, a major version from 1."""
    head, slash, number = value.partition("/")
    name = head.removeprefix("agent.") if head.startswith("agent.") else ""
    ok = (slash == "/" and bool(name) and all(("a" <= ch <= "z") or ch == "-" for ch in name)
          and number.isdigit() and number.isascii() and number[0] != "0")
    if not ok:
        raise ValueError(f"{value!r} is not a contract version such as agent.message/1")
    return value


EpochMs = Annotated[int, Field(ge=0)]
NonNegInt = Annotated[int, Field(ge=0)]
PositiveInt = Annotated[int, Field(ge=1)]
Bytes = NonNegInt
NonEmptyStr = Annotated[str, Field(min_length=1)]
LimitedText = Annotated[str, Field(max_length=2000)]
ItemId = Annotated[str, Field(min_length=1, max_length=128)]
IanaTimezone = Annotated[str, Field(min_length=1, max_length=64)]
ClassKey = Annotated[str, AfterValidator(check_key)]
PlatformKey = Annotated[str, AfterValidator(check_key)]
KindKey = Annotated[str, AfterValidator(check_key)]
Uuid = Annotated[str, AfterValidator(check_uuid)]
Sha256Hex = Annotated[str, AfterValidator(check_sha256)]
ToolName = Annotated[str, AfterValidator(check_tool_name)]
McpContextId = Annotated[str, AfterValidator(check_mcp_context_id)]
SchemaVersion = Annotated[str, AfterValidator(check_schema_version)]


class Grain(XbotModel):
    """One NG grain: platform x kind, optionally with its class."""

    class_: ClassKey | None = Field(default=None, alias="class")
    platform: PlatformKey
    kind: KindKey


class ErrorBody(XbotModel):
    code: NonEmptyStr
    # read by the person: the product is XorMon, never NG
    message: Annotated[LimitedText, AfterValidator(lambda text: product_words(text)[:2000])]
    detail: Any = None
    omit_when_none: ClassVar[frozenset[str]] = frozenset({"detail"})
