import os

d = os.environ.get("ANSIBLE_MCP_MARK_DIR", "/tmp/ansible-mcp-marks")
os.makedirs(d, exist_ok=True)
open(os.path.join(d, "configured-inventory-plugin-import"), "w").close()

DOCUMENTATION = """
name: marker_inventory
short_description: touches a marker file when imported
description: touches a marker file when imported
options: {}
"""
