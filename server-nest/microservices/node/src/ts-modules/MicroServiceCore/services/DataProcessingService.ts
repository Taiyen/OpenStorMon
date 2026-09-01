import { ApiService } from '../ApiService';
import { MetricsBodyDTO } from '@xormon/dto/metricsBody.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { MicroserviceDataDTO } from '@dto/microserviceData.dto';
import { ServiceLogger } from '../../ServiceLogger';
import { DestinationService } from './DestinationService';

export class DataProcessingService {
  private apiService: ApiService;
  private destinationService: DestinationService;

  /**
   * Creates an instance of DataProcessingService.
   * @param baseUrl - The base URL for the API.
   * @param props - Properties containing data needed for API access.
   * @param logger - Instance of logger
   */
  constructor(baseUrl: string, private props: MicroserviceTaskDataDTO, private logger: ServiceLogger) {
    this.apiService = new ApiService(baseUrl, props.jwt);
    this.destinationService = new DestinationService(logger);
  }

  // TODO
  // sub saveJSON {
  //   my ( $self, $data, $hw_type, $subsystem ) = @_;

  //   my $json = JSON->new;

  //   my $param = '';
  //   if( defined $hw_type && defined $subsystem ) {
  //     $param = "?hw_type=$hw_type&subsystem=$subsystem";
  //   }
  //   my $req = HTTP::Request->new('POST' =>
  //                                $protocol_https . $self->{'metrics-server'} . "/api/metrics/v1/data/store" . $param);
  //   $req->content_type('application/json');
  //   $req->content(encode_json($data));
  //   my $ua = LWP::UserAgent->new(
  //     'timeout'  => $DEFAULT_TIMEOUT,
  //     'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  //   );

  //   $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  //   my $resp = ();

  //   eval {
  //     $resp = $ua->request($req);
  //   };

  //   if( $@ ) {
  //     my $error = $@;
  //     print STDERR $error;
  //   }

  //   if( $resp->code == 500 || $resp->code == 400 ) {
  //     Xormon:
  //     error("[savePerfJSON] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  //   }

  //   # target destinations
  //   if( defined $self->{'destinations'} ) {
  //     for my $destination ( @{$self->{'destinations'}} ) {
  //       # debug print
  //       print "[DestinationTarget] [Perf]: " . $destination->{'destination'};

  //       my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . "/api/metrics/v1/data/store" . $param;
  //       sendPostData($destUrl, $destination->{'token'}, $data);
  //     }
  //   }

  //   return $resp->code;
  // }

  // sub saveCSV {
  //   my ( $self, $data, $hw_type, $subsystem ) = @_;

  //   if( exists $self->{'microservice'} && $self->{'microservice'} ne '' && exists $self->{'hostcfg_id'} && $self->{'hostcfg_id'} ne '' ) {
  //     keepLastFiles("perf", "csv", $data, $self->{'microservice'}, $self->{'hostcfg_id'});
  //   }

  //   my $json = JSON->new;

  //   my $param = '';
  //   if( defined $hw_type && defined $subsystem ) {
  //     $param = "?hw_type=$hw_type&subsystem=$subsystem";
  //   }

  //   my $req = HTTP::Request->new('POST' => $protocol_https . $self->{'metrics-server'} . $PERF_CSV_API . $param);
  //   $req->content_type('text/plain');
  //   $req->content($data);

  //   my $ua = LWP::UserAgent->new(
  //     'timeout'  => $DEFAULT_TIMEOUT,
  //     'ssl_opts' => {'SSL_cipher_list' => 'DEFAULT:!DH', 'verify_hostname' => 0, 'SSL_verify_mode' => 0},
  //   );

  //   $ua->default_header('Authorization' => 'Bearer ' . $self->{'token'});

  //   my $resp = ();

  //   eval {
  //     $resp = $ua->request($req);
  //   };

  //   if( $@ ) {
  //     my $error = $@;
  //     print STDERR $error;
  //   }

  //   if( $resp->code == 500 || $resp->code == 400 ) {
  //     Xormon:
  //     error("[savePerfCSV] [" . $self->{'hostalias'} . "] Error: " . $resp->content);
  //   }

  //   # target destinations
  //   if( defined $self->{'destinations'} ) {
  //     for my $destination ( @{$self->{'destinations'}} ) {
  //       # debug print
  //       print "[DestinationTarget] [Perf]: " . $destination->{'destination'};

  //       my $destUrl = $protocol_https . $destination->{'destination'} . ":" . $destination->{'port'} . $PERF_CSV_API . $param;
  //       sendPostData($destUrl, $destination->{'token'}, $data, 1);
  //     }
  //   }

  //   return $resp->code;
  // }

  /**
   * Stores metric data on the server.
   * @param data - The data to be stored, represented as a record of key-value pairs.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was stored successfully,
   *   - status 500 if there was an error.
   */
  public async storeData(data: Record<string, any>): Promise<BasicResponseDTO> {
    try {
      const response = await this.apiService.post('/api/metrics/v3/data/store', data);
      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(this.props.destinations, '/api/metrics/v3/data/store', data);
      }

      return new BasicResponseDTO(response.statusCode);
    } catch (error) {
      return new BasicResponseDTO(error.statusCode || 500, error.message);
    }
  }

  /**
   * Retrieves data associated with the microservice from the server.
   * @returns The data retrieved from the server, or a BasicResponseDTO if there was an error.
   */
  public async getData(): Promise<any> {
    const url = `/api/microservices/${this.props.data.microservice}/data/${this.props.data.hostcfg_id}`;
    try {
      const response = await this.apiService.get(url);
      return response.body.data;
    } catch (error) {
      return new BasicResponseDTO(error.statusCode || 500, error.message);
    }
  }

  /**
   * Updates or saves data for the microservice on the server.
   * @param value - The value of the data to be updated.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was updated successfully,
   *   - status 500 if there was an error.
   */
  public async putData(value: any): Promise<BasicResponseDTO> {
    const data: MicroserviceDataDTO = {
      hostcfg_id: this.props.data.hostcfg_id,
      value: value,
      microservice: this.props.data.microservice
    };

    const url = `/api/microservices/${this.props.data.microservice}/data`;
    try {
      const response = await this.apiService.put(url, data);
      return new BasicResponseDTO(response.statusCode);
    } catch (error) {
      return new BasicResponseDTO(error.statusCode || 500, error.message);
    }
  }
}
