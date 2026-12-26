// Source: blue/src/IRootReader.h:27-44 (IRootReaderException)

/**
 * `IRootReaderException`: a reader's failure, with its message.
 *
 * Carbon: IRootReaderException (blue/src/IRootReader.h:27-44)
 *
 * @adapted it extends `Error`, JavaScript's `std::exception`; Carbon's `what()` is the error's `message`.
 */
export class IRootReaderException extends Error
{
  /**
   * `IRootReaderException(message)`.
   *
   * @implemented
   * @param {string} message The message.
   */
  constructor(message)
  {
    super(message);
  }

  /**
   * `what()` (IRootReader.h:38-41): the message.
   *
   * @implemented
   * @returns {string} The message.
   * @carbon
   */
  what()
  {
    return this.message;
  }
}
