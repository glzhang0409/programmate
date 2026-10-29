"""BUAA CAS page-redirect authentication helpers."""

from dataclasses import dataclass
from urllib.parse import urlencode

import requests
from defusedxml import ElementTree


class CASAuthenticationError(RuntimeError):
    """Raised when CAS rejects a ticket or returns an invalid response."""


@dataclass(frozen=True)
class CASUser:
    username: str
    name: str
    employee_number: str
    attributes: dict[str, str]


def build_login_url(login_url: str, service_url: str) -> str:
    return f"{login_url}?{urlencode({'service': service_url})}"


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def parse_service_response(xml_text: str) -> CASUser:
    try:
        root = ElementTree.fromstring(xml_text)
    except ElementTree.ParseError as exc:
        raise CASAuthenticationError("统一认证返回了无法解析的数据") from exc

    failure = next(
        (node for node in root.iter() if _local_name(node.tag) == "authenticationFailure"),
        None,
    )
    if failure is not None:
        code = failure.attrib.get("code", "AUTHENTICATION_FAILED")
        raise CASAuthenticationError(f"统一认证票据验证失败（{code}）")

    success = next(
        (node for node in root.iter() if _local_name(node.tag) == "authenticationSuccess"),
        None,
    )
    if success is None:
        raise CASAuthenticationError("统一认证响应中缺少 authenticationSuccess")

    attributes: dict[str, str] = {}
    for node in success.iter():
        key = _local_name(node.tag)
        value = (node.text or "").strip()
        if value and key not in {"authenticationSuccess", "attributes"}:
            attributes[key] = value

    username = attributes.get("user", "")
    if not username:
        raise CASAuthenticationError("统一认证响应中缺少用户账号")

    return CASUser(
        username=username,
        name=attributes.get("name", ""),
        employee_number=attributes.get("employeeNumber", ""),
        attributes=attributes,
    )


def validate_ticket(
    validate_url: str,
    service_url: str,
    ticket: str,
    *,
    connect_timeout: float = 5.0,
    read_timeout: float = 10.0,
) -> CASUser:
    try:
        response = requests.get(
            validate_url,
            params={"service": service_url, "ticket": ticket},
            timeout=(connect_timeout, read_timeout),
        )
        response.raise_for_status()
    except requests.RequestException as exc:
        raise CASAuthenticationError("暂时无法连接统一认证服务器") from exc

    return parse_service_response(response.text)
