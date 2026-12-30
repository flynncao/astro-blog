# Bookshelf

The bookshelf tracks which books the reader wants to read, is reading, or has read. It keeps the reader's history together across editions and platforms.

## Language

**Book**:
One work is a single **Book** across Douban and Goodreads, including both its Chinese and English editions. Reading either edition counts as reading that **Book**, and each later **Reading** adds to the same history.
_Avoid_: Douban ID, Goodreads ID, or edition language as the identity of a **Book**

**Reading**:
A **Reading** is one pass through a **Book**. Reading the original after finishing a translation counts as a second **Reading** of that **Book**.
_Avoid_: New book, duplicate book

**Shelf status**:
A **Book** has one **Shelf status** across all editions and platforms. Finishing any edition places the **Book** in Read even if another edition is marked Reading or Want to read.
_Avoid_: Edition status, platform status
