# Rube / Composio setup check (2026-11-26)

- Official Rube homepage says Rube was discontinued May 16, 2026 and points users to Composio For You: https://www.rube.app/
- Official Composio Connect guide says its current MCP endpoint is `https://connect.composio.dev/mcp`, supporting discovery, on-demand OAuth authorization, and tool execution for connected apps: https://docs.composio.dev/docs/composio-connect
- Official Composio MCP setup page also says to copy/add `https://connect.composio.dev/mcp` to an MCP-compatible client: https://composio.dev/mcp
- Official Epic Games toolkit page says Epic Games operations are available via MCP/API, and its FAQ states Epic Games requires the user's own OAuth app registered with Epic, then its client ID and secret configured in Composio: https://composio.dev/toolkits/epic_games
- Official Composio MCP API reference describes the older standalone MCP management API as deprecated in favor of session MCP endpoints: https://docs.composio.dev/reference/api-reference/mcp
- This Manus session had no existing Rube or Composio connector when checked with `manus-config connector search`.
