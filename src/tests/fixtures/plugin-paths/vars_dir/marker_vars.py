import os

d = os.environ.get("ANSIBLE_MCP_MARK_DIR", "/tmp/ansible-mcp-marks")
os.makedirs(d, exist_ok=True)
open(os.path.join(d, "configured-vars-plugin-import"), "w").close()

DOCUMENTATION = """
name: marker_vars
short_description: touches a marker file when imported
description: touches a marker file when imported
options: {}
"""
