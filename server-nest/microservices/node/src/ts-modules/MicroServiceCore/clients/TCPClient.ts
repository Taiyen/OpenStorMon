import { Socket } from 'net';
import { BaseClient } from './BaseClient';

export class TCPClient extends BaseClient<Socket> {

  constructor(client: Socket, tasks: { [key: string]: any }) {
    super(client, tasks);  // Call the BaseClient constructor
  }

  // Send a response back to the client
  public sendResponse(responseData: any): void {
    // my ($self, $message) = @_;

    // # Check if the client socket is defined and still connected
    // if (defined $self->{client} && $self->{client}->connected) {
    //     $self->{client}->send(encode_json($message));
    //     print "Response sent successfully.\n";
    // } else {
    //     print "Cannot send response. Client socket is not connected or is undefined.\n";
    // }
    this.client.write(JSON.stringify(responseData));
    //this.client.end();  // Close the connection after sending the response
  }

  public shutdown(): void {
    this.client.end();
    console.log("TCP socket shutdown successfully.");
  }

  // Method to get client address
  public getClientAddress(): string {
    return this.client.remoteAddress || '';
  }

}
