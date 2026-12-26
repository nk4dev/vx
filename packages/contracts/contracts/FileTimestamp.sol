// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract FileTimestamp {
    event TimestampSet(uint256 indexed hash, uint256 timestamp);

    mapping(uint256 => uint256) public hashToTimestamp;

    function setTimestamp(uint256 hash, uint256 timestamp) public {
        require(hashToTimestamp[hash] == 0, "Timestamp already set");
        hashToTimestamp[hash] = timestamp;
        emit TimestampSet(hash, timestamp);
    }

    function getTimestamp(uint256 hash) public view returns (uint256) {
        require(hashToTimestamp[hash] != 0, "Timestamp not set");
        return hashToTimestamp[hash];
    }
}
