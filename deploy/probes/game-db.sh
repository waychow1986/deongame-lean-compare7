#!/usr/bin/env bash
# 探测 game-db（PostgreSQL）：可达性与认证。只用 bash 与 python3（平台探测环境可用工具）。
# 输入：AIDH_DEP_GAME_DB_ADDRESS（主机:端口）、AIDH_DEP_GAME_DB_DATABASE、AIDH_DEP_GAME_DB_USER、
#       AIDH_DEP_GAME_DB_PASSWORD（机密，不输出）、AIDH_DEP_GAME_DB_SSLMODE（disable | require）。
# 输出：$AIDH_PROBE_RESULT（JSON：reachable、authenticated、results）。本依赖没有具名约束，results 为空。
set -uo pipefail
: "${AIDH_PROBE_RESULT:?AIDH_PROBE_RESULT not set}"
exec python3 -I - <<'PY'
import hashlib, hmac, base64, json, os, socket, ssl, struct, secrets

out_path = os.environ["AIDH_PROBE_RESULT"]
result = {"reachable": False, "authenticated": False, "results": []}

def write(evidence):
    with open(out_path, "w") as f:
        json.dump(result, f)
    print(evidence)

addr = os.environ.get("AIDH_DEP_GAME_DB_ADDRESS", "")
db = os.environ.get("AIDH_DEP_GAME_DB_DATABASE", "")
user = os.environ.get("AIDH_DEP_GAME_DB_USER", "")
pw = os.environ.get("AIDH_DEP_GAME_DB_PASSWORD", "")
sslmode = os.environ.get("AIDH_DEP_GAME_DB_SSLMODE", "disable")
host, _, port = addr.rpartition(":")
if not host or not port.isdigit() or not db or not user:
    write("missing or malformed access fields"); raise SystemExit(0)

def recv_exact(s, n):
    buf = b""
    while len(buf) < n:
        chunk = s.recv(n - len(buf))
        if not chunk: raise ConnectionError("connection closed by server")
        buf += chunk
    return buf

def read_msg(s):
    t = recv_exact(s, 1); ln = struct.unpack("!I", recv_exact(s, 4))[0]
    return t, recv_exact(s, ln - 4)

def send(s, t, body):
    s.sendall(t + struct.pack("!I", len(body) + 4) + body)

def err_fields(body):
    d = {}
    for part in body.split(b"\0"):
        if part: d[chr(part[0])] = part[1:].decode(errors="replace")
    return d

try:
    s = socket.create_connection((host, int(port)), timeout=10)
except OSError as e:
    write("tcp connect failed: %s" % type(e).__name__); raise SystemExit(0)
result["reachable"] = True
try:
    if sslmode == "require":
        s.sendall(struct.pack("!II", 8, 80877103))
        if recv_exact(s, 1) != b"S":
            write("server refused TLS while SSLMODE=require"); raise SystemExit(0)
        ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
        s = ctx.wrap_socket(s)
    params = b"user\0" + user.encode() + b"\0database\0" + db.encode() + b"\0\0"
    body = struct.pack("!I", 196608) + params
    s.sendall(struct.pack("!I", len(body) + 4) + body)
    while True:
        t, b = read_msg(s)
        if t == b"E":
            f = err_fields(b); code = f.get("C", "")
            if code.startswith("28") or code == "3D000":
                write("authentication rejected (SQLSTATE %s)" % code)
            else:
                write("server error during startup (SQLSTATE %s)" % code)
            raise SystemExit(0)
        if t != b"R": continue
        kind = struct.unpack("!I", b[:4])[0]
        if kind == 0: break
        if kind == 3:
            send(s, b"p", pw.encode() + b"\0")
        elif kind == 5:
            salt = b[4:8]
            inner = hashlib.md5(pw.encode() + user.encode()).hexdigest().encode()
            send(s, b"p", b"md5" + hashlib.md5(inner + salt).hexdigest().encode() + b"\0")
        elif kind == 10:
            mechs = [m for m in b[4:].split(b"\0") if m]
            if b"SCRAM-SHA-256" not in mechs:
                write("unsupported SASL mechanisms"); raise SystemExit(0)
            cnonce = base64.b64encode(secrets.token_bytes(18)).decode()
            first_bare = "n=,r=" + cnonce
            first = ("n,," + first_bare).encode()
            send(s, b"p", b"SCRAM-SHA-256\0" + struct.pack("!I", len(first)) + first)
            t, b = read_msg(s)
            if t == b"E": write("authentication rejected (SQLSTATE %s)" % err_fields(b).get("C", "")); raise SystemExit(0)
            server_first = b[4:].decode()
            attrs = dict(x.split("=", 1) for x in server_first.split(","))
            salted = hashlib.pbkdf2_hmac("sha256", pw.encode(), base64.b64decode(attrs["s"]), int(attrs["i"]))
            ckey = hmac.new(salted, b"Client Key", hashlib.sha256).digest()
            skey = hashlib.sha256(ckey).digest()
            final_wo = "c=biws,r=" + attrs["r"]
            auth_msg = ",".join([first_bare, server_first, final_wo]).encode()
            sig = hmac.new(skey, auth_msg, hashlib.sha256).digest()
            proof = base64.b64encode(bytes(a ^ c for a, c in zip(ckey, sig))).decode()
            send(s, b"p", (final_wo + ",p=" + proof).encode())
        elif kind in (11, 12):
            continue
        else:
            write("unsupported authentication method %d" % kind); raise SystemExit(0)
    while True:
        t, b = read_msg(s)
        if t == b"Z": break
        if t == b"E": write("server error after auth (SQLSTATE %s)" % err_fields(b).get("C", "")); raise SystemExit(0)
    send(s, b"Q", b"SELECT 1\0")
    while True:
        t, b = read_msg(s)
        if t == b"E": write("query failed (SQLSTATE %s)" % err_fields(b).get("C", "")); raise SystemExit(0)
        if t == b"Z": break
    result["authenticated"] = True
    send(s, b"X", b"")
    write("connected, authenticated and ran SELECT 1")
except (OSError, ConnectionError) as e:
    write("connection error after connect: %s" % type(e).__name__)
PY
