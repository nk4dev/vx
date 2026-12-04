// eslint-disable-next-line @typescript-eslint/no-var-requires
const solc = require('solc');

const VX_COLLECTION_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract VXCollection {
    string private _name;
    string private _symbol;
    address public owner;
    uint256 private _nextTokenId = 1;

    mapping(uint256 => address) private _owners;
    mapping(address => uint256) private _balances;
    mapping(uint256 => string) private _tokenURIs;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);

    constructor(string memory name_, string memory symbol_) {
        _name = name_;
        _symbol = symbol_;
        owner = msg.sender;
    }

    function name() public view returns (string memory) {
        return _name;
    }

    function symbol() public view returns (string memory) {
        return _symbol;
    }

    function balanceOf(address account) public view returns (uint256) {
        require(account != address(0), "VXCollection: balance query for the zero address");
        return _balances[account];
    }

    function ownerOf(uint256 tokenId) public view returns (address) {
        address tokenOwner = _owners[tokenId];
        require(tokenOwner != address(0), "VXCollection: owner query for nonexistent token");
        return tokenOwner;
    }

    function tokenURI(uint256 tokenId) public view returns (string memory) {
        require(_owners[tokenId] != address(0), "VXCollection: URI query for nonexistent token");
        return _tokenURIs[tokenId];
    }

    function safeMint(address to, string memory uri) public returns (uint256) {
        require(msg.sender == owner, "VXCollection: caller is not the owner");
        require(to != address(0), "VXCollection: mint to the zero address");

        uint256 tokenId = _nextTokenId++;
        _owners[tokenId] = to;
        _balances[to] += 1;
        _tokenURIs[tokenId] = uri;

        emit Transfer(address(0), to, tokenId);
        return tokenId;
    }

    function mint(address to, uint256 tokenId) public {
        require(msg.sender == owner, "VXCollection: caller is not the owner");
        require(to != address(0), "VXCollection: mint to the zero address");
        require(_owners[tokenId] == address(0), "VXCollection: token already minted");

        _owners[tokenId] = to;
        _balances[to] += 1;

        emit Transfer(address(0), to, tokenId);
    }
}
`;

export type CompiledVXCollection = {
  abi: any[];
  bytecode: string;
};

let cachedArtifact: CompiledVXCollection | null = null;

export function compileVXCollection(): CompiledVXCollection {
  if (cachedArtifact) return cachedArtifact;

  const input = {
    language: 'Solidity',
    sources: {
      'VXCollection.sol': {
        content: VX_COLLECTION_SOURCE,
      },
    },
    settings: {
      evmVersion: 'paris',
      optimizer: {
        enabled: true,
        runs: 200,
      },
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode.object'],
        },
      },
    },
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (output.errors || []).filter((e: any) => e.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`Failed to compile VXCollection: ${errors.map((e: any) => e.formattedMessage).join('\n')}`);
  }

  const contract = output.contracts?.['VXCollection.sol']?.VXCollection;
  if (!contract || !contract.evm?.bytecode?.object) {
    throw new Error('VXCollection compilation produced no bytecode');
  }

  cachedArtifact = {
    abi: contract.abi,
    bytecode: `0x${contract.evm.bytecode.object}`,
  };
  return cachedArtifact;
}
