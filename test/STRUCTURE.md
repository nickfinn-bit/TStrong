# How this folder is structured

## About

description: How this folder's tests are laid out (area, component, case) and how to run them.
aim: To keep each test where it belongs and each run to the parts a change touches.
numerical_result_summary: 2 test files in 2 area folders: 1 in `server/`, 1 in `live/`.

## Layout

The tests here are a hierarchy, nothing to do with git: area (a folder), then component (a file), then case (one test). Put each new test where it belongs in it.

## Running them
- While you iterate, rerun only the cases a fix touches.
- Once the work is done, run the parts a change touches in full, once, before your final message.
- Never run the whole suite blindly.
