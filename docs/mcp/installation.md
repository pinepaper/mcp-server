# MCP Server Installation

Install the PinePaper MCP Server to create animated graphics with AI assistants like Claude Desktop.

[![npm version](https://badge.fury.io/js/%40pinepaper.studio%2Fmcp-server.svg)](https://www.npmjs.com/package/@pinepaper.studio/mcp-server)

**Installing for someone, as an AI agent?** Follow [the agent steps](../AGENT_INSTALL.md).

## Quick Start

### 1. Install

```bash
# Using npm
npm install -g @pinepaper.studio/mcp-server puppeteer-core

# Using npx (no installation required)
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

### 2. Configure Claude Desktop

Add to your `claude_desktop_config.json`:

**macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`

**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "pinepaper": {
      "command": "npx",
      "args": ["-y", "-p", "puppeteer-core", "-p", "@pinepaper.studio/mcp-server", "pinepaper-mcp"]
    }
  }
}
```

### 3. Restart Claude Desktop

Restart Claude Desktop to load the MCP server.

### 4. Start Creating

Try these prompts in Claude Desktop:

- *"Create a red pulsing text that says HELLO"*
- *"Create a sun and earth, make earth orbit the sun"*
- *"Add a sunburst background with blue and purple colors"*
- *"Create an animated logo with sparkle effect"*

## Alternative Installation Methods

### Global Installation

For frequent use, install globally:

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

Then use in config:

```json
{
  "mcpServers": {
    "pinepaper": {
      "command": "pinepaper-mcp"
    }
  }
}
```

### Local Development

Clone and run locally:

```bash
git clone https://github.com/pinepaper/mcp-server.git
cd mcp-server

# Using npm
npm install
npm run build

# Using bun
bun install
bun run build
```

Then configure with absolute path:

```json
{
  "mcpServers": {
    "pinepaper": {
      "command": "node",
      "args": ["/full/path/to/mcp-server/dist/cli.js"]
    }
  }
}
```

## Verify Installation

After configuring, ask Claude:

> "What PinePaper tools do you have available?"

It should name `pinepaper_draw`, which makes films, pictures and pages to print, and a few more for editable scenes. The other tools load when they are needed.

Every tool, setting and command: [Reference](../REFERENCE.md). Which tool for which request: [Workflow guide](../WORKFLOW_GUIDE.md).

## Troubleshooting

### Server Not Loading

1. Check config file syntax (valid JSON)
2. Verify Node.js is installed: `node --version`
3. Check Claude Desktop logs for errors

### Tools Not Available

1. Restart Claude Desktop after config changes
2. Ensure npx is in your PATH
3. Try global installation instead of npx

### Connection Issues

With enforced agent mode (v1.5.0+), the browser connects automatically on the first tool call. If you see connection errors:

1. Run `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch`: it says what is missing
2. Check server logs for browser launch errors
3. Verify network access to https://pinepaper.studio

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PINEPAPER_DEBUG` | Enable debug logging | `false` |
| `PINEPAPER_LOG_LEVEL` | Log level (error/warn/info/debug) | `info` |

## Links

- [npm Package](https://www.npmjs.com/package/@pinepaper.studio/mcp-server)
- [GitHub Repository](https://github.com/pinepaper/mcp-server)
- [MCP Specification](https://modelcontextprotocol.io)
- [PinePaper Studio](https://pinepaper.studio)
